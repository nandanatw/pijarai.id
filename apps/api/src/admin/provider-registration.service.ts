import { Inject, Injectable, Logger, BadRequestException } from "@nestjs/common";
import { ProviderConfigKind, TokenTier } from "@pijarai/types";
import type { UpstreamProvider } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { CryptoService } from "../common/crypto.service";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";
import { NineRouterAuth } from "@pijarai/nine-router";

export interface RegisteredProvider {
  tier: TokenTier;
  nodeId: string;
  connectionId: string;
  baseUrl: string;
}

export interface RegistrationResult {
  results: RegisteredProvider[];
  errors: Array<{ tier: TokenTier; error: string }>;
}

/**
 * Registers WeizeRouter master keys (REGULAR/PREMIUM) into 9Router as
 * openai-compatible provider nodes + key connections. This is the step that
 * turns a stored `ProviderConfig` secret into a working upstream route.
 *
 * The combined setup reuses successful registrations when settings are unchanged.
 * Changed credentials create fresh nodes/connections; previous remote resources
 * are not deleted automatically.
 */
@Injectable()
export class ProviderRegistrationService {
  private readonly logger = new Logger(ProviderRegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(UPSTREAM_PROVIDER) private readonly upstream: UpstreamProvider,
  ) {}

  private prefixFor(tier: TokenTier): string {
    return tier === TokenTier.PREMIUM ? "weizerouter-premium" : "weizerouter-regular";
  }

  private nodeNameFor(tier: TokenTier): string {
    return tier === TokenTier.PREMIUM ? "WeizeRouter Premium" : "WeizeRouter Regular";
  }

  private normalizeBaseUrl(value: string): string {
    let url: URL;
    try {
      url = new URL(value.trim());
    } catch {
      throw new BadRequestException("Base URL tidak valid.");
    }
    if (
      !["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash ||
      ["169.254.169.254", "metadata.google.internal"].includes(url.hostname)
    ) {
      throw new BadRequestException("Gunakan Base URL HTTP/HTTPS tanpa kredensial, query, atau fragment.");
    }
    return url.toString().replace(/\/+$/, "").replace(/\/v1$/, "");
  }

  async settings() {
    const configs = await this.prisma.providerConfig.findMany({
      where: { kind: ProviderConfigKind.WEIZEROUTER_MASTER },
    });
    const routerConfig = await this.prisma.providerConfig.findFirst({
      where: { kind: ProviderConfigKind.NINEROUTER_ADMIN, tier: null },
      orderBy: { updatedAt: "desc" },
    });
    const mask = (ciphertext?: string) => {
      if (!ciphertext) return null;
      try {
        const plain = this.crypto.decrypt(ciphertext);
        if (plain.length <= 8) return `${plain.length} chars`;
        return `${plain.slice(0, 4)}…${plain.slice(-4)}`;
      } catch {
        return null;
      }
    };
    const tiers = [TokenTier.REGULAR, TokenTier.PREMIUM].map((tier) => {
      const config = configs.find((c) => c.tier === tier);
      return {
        tier,
        configured: Boolean(config?.valueCiphertext),
        status: config?.status ?? "unconfigured",
        keyHint: mask(config?.valueCiphertext),
      };
    });
    const urls = [...new Set(configs.filter((c) => c.tier !== null).map((c) =>
      this.normalizeBaseUrl(c.baseUrl ?? process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.com"),
    ))];
    return {
      baseUrl: urls[0] ?? this.normalizeBaseUrl(process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.com"),
      mixedBaseUrls: urls.length > 1,
      configured: tiers.every((t) => t.configured),
      tiers,
      routerAdminConfigured: Boolean(routerConfig?.valueCiphertext || process.env.NINEROUTER_ADMIN_PASSWORD || process.env.NINEROUTER_CLI_TOKEN),
    };
  }

  async connect(input: {
    baseUrl: string;
    secret?: string;
    regularSecret?: string;
    premiumSecret?: string;
    routerAdminPassword?: string;
  }): Promise<RegistrationResult> {
    const normalizedUrl = this.normalizeBaseUrl(input.baseUrl);
    // Per-tier keys take precedence; the legacy single `secret` is a fallback
    // that fills any tier without its own key. This is the fix for the "my key
    // changed" bug: a single shared key used to overwrite BOTH tiers.
    const keys: Record<TokenTier, string | undefined> = {
      [TokenTier.REGULAR]: (input.regularSecret ?? input.secret)?.trim() || undefined,
      [TokenTier.PREMIUM]: (input.premiumSecret ?? input.secret)?.trim() || undefined,
    };
    if (input.routerAdminPassword) {
      try {
        await new NineRouterAuth({
          baseUrl: process.env.NINEROUTER_BASE_URL ?? "http://localhost:20128",
          adminPassword: input.routerAdminPassword,
        }).getSessionCookie();
      } catch {
        throw new BadRequestException("Tidak dapat login ke 9Router. Periksa password admin 9Router dan koneksi server. Konfigurasi belum diubah.");
      }
    }
    // Save both tiers together; remote registration happens after the transaction.
    await this.prisma.$transaction(async (tx) => {
      const configs = await tx.providerConfig.findMany({
        where: { kind: ProviderConfigKind.WEIZEROUTER_MASTER },
      });
      const tiers = [TokenTier.REGULAR, TokenTier.PREMIUM];
      // A tier needs a key when nothing is stored for it yet.
      if (tiers.some((tier) => !configs.find((c) => c.tier === tier)?.valueCiphertext && !keys[tier])) {
        throw new BadRequestException("Masukkan master API key untuk tier yang belum terkonfigurasi.");
      }
      if (input.routerAdminPassword) {
        const where = { kind: ProviderConfigKind.NINEROUTER_ADMIN, tier: null };
        const existing = await tx.providerConfig.findFirst({ where });
        const data = { valueCiphertext: this.crypto.encrypt(input.routerAdminPassword), status: "configured" };
        if (existing) {
          await tx.providerConfig.updateMany({ where, data });
        } else {
          await tx.providerConfig.create({ data: { ...where, ...data } });
        }
      }
      for (const tier of tiers) {
        const existing = configs.find((c) => c.tier === tier);
        const key = keys[tier];
        const unchanged = existing &&
          (!key || this.crypto.decrypt(existing.valueCiphertext) === key) &&
          this.normalizeBaseUrl(existing.baseUrl ?? process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.com") === normalizedUrl;
        const valueCiphertext = unchanged ? existing.valueCiphertext : key ? this.crypto.encrypt(key) : existing!.valueCiphertext;
        await tx.providerConfig.upsert({
          where: { kind_tier: { kind: ProviderConfigKind.WEIZEROUTER_MASTER, tier } },
          create: { kind: ProviderConfigKind.WEIZEROUTER_MASTER, tier, valueCiphertext, baseUrl: normalizedUrl, status: "configured" },
          update: {
            valueCiphertext, baseUrl: normalizedUrl,
            // Even when the stored key is unchanged, upstream may have revoked it
            // (status can be stale). Re-registration is cheap and safe, so clear
            // lastCheckedAt to force the remote sync below.
            ...(!unchanged ? { status: "configured", lastCheckedAt: null } : { lastCheckedAt: null }),
          },
        });
      }
    });
    // Always re-verify/re-apply remote registration: a stored key can have been
    // revoked upstream, and registerAll(true) would skip it otherwise.
    return this.registerAll(false);
  }

  /**
   * Register one tier. Master key must already exist in ProviderConfig.
   *
   * When the tier was registered before, this ROTATES the key on the existing
   * connection (PUT /api/providers/:id) instead of creating a new node —
   * recreating would leave every model pointing at the stale connection.
   */
  async registerTier(tier: TokenTier, explicitKey?: string): Promise<RegisteredProvider> {
    const config = await this.prisma.providerConfig.findFirst({
      where: { kind: ProviderConfigKind.WEIZEROUTER_MASTER, tier },
    });
    const masterKey = explicitKey ?? (config ? this.crypto.decrypt(config.valueCiphertext) : undefined);
    if (!masterKey) {
      throw new BadRequestException(
        `Master key untuk tier ${tier} belum diset. Simpan lewat /admin/providers dulu.`,
      );
    }

    const baseUrl = this.normalizeBaseUrl(config?.baseUrl ?? process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.com");
    const previous = config?.status?.match(/^registered:([^:]+):([^:]+)$/);
    const existingNodeId = previous?.[1];
    const existingConnectionId = previous?.[2];

    let nodeId = existingNodeId;
    let connectionId = existingConnectionId;

    if (existingNodeId && existingConnectionId) {
      // Rotation path: always re-apply the stored key to the existing connection.
      // Upstream can revoke a key while our stored value stays unchanged, so an
      // idempotent PUT is safer than assuming the registration still works.
      const updated = await this.upstream
        .updateProviderConnectionKey(existingConnectionId, masterKey)
        .catch(() => false);
      if (updated) {
        this.logger.log(`Rotated ${tier} key on connection=${existingConnectionId}`);
      } else {
        // Connection was deleted remotely: recreate node + connection.
        this.logger.warn(`${tier} connection ${existingConnectionId} missing; recreating`);
        nodeId = undefined;
        connectionId = undefined;
      }
    }

    if (!nodeId || !connectionId) {
      const node = await this.upstream.createProviderNode({
        name: this.nodeNameFor(tier),
        prefix: this.prefixFor(tier),
        baseUrl: `${baseUrl}/v1`,
        type: "openai-compatible",
        apiType: "chat",
      });
      const connection = await this.upstream.createProviderConnection({
        providerNodeId: node.id,
        name: `${this.nodeNameFor(tier)} master`,
        apiKey: masterKey,
      });
      nodeId = node.id;
      connectionId = connection.id;
    }

    const status = `registered:${nodeId}:${connectionId}`;
    if (config) {
      await this.prisma.providerConfig.update({
        where: { id: config.id },
        data: { status, lastCheckedAt: new Date() },
      });
    } else if (explicitKey) {
      await this.prisma.providerConfig.create({
        data: {
          kind: ProviderConfigKind.WEIZEROUTER_MASTER,
          tier,
          valueCiphertext: this.crypto.encrypt(explicitKey),
          status,
          lastCheckedAt: new Date(),
        },
      });
    }

    this.logger.log(`Registered ${tier}: node=${nodeId} connection=${connectionId}`);
    return { tier, nodeId, connectionId, baseUrl };
  }

  /** Register both tiers; returns per-tier results (partial failures reported). */
  async registerAll(reuseRegistered = false): Promise<RegistrationResult> {
    const results: RegisteredProvider[] = [];
    const errors: Array<{ tier: TokenTier; error: string }> = [];
    for (const tier of [TokenTier.REGULAR, TokenTier.PREMIUM]) {
      try {
        if (reuseRegistered) {
          const config = await this.prisma.providerConfig.findFirst({
            where: { kind: ProviderConfigKind.WEIZEROUTER_MASTER, tier },
          });
          const match = config?.status.match(/^registered:([^:]+):([^:]+)$/);
          if (match) {
            results.push({
              tier, nodeId: match[1]!, connectionId: match[2]!,
              baseUrl: this.normalizeBaseUrl(config!.baseUrl ?? process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.com"),
            });
            continue;
          }
        }
        results.push(await this.registerTier(tier));
      } catch (error) {
        // Upstream errors may echo submitted credentials; never return them.
        const message = error instanceof Error ? error.message : "";
        const detail = message.startsWith("9Router admin auth not configured:")
          ? "Isi password admin 9Router pada panel ini."
          : /^9Router login failed \((401|403)\)$/.test(message)
            ? "Password admin 9Router ditolak. Gunakan password dashboard 9Router, bukan password PijarAI."
            : "Pendaftaran gagal. Periksa Base URL, master key, dan akses admin 9Router.";
        errors.push({ tier, error: detail });
      }
    }
    return { results, errors };
  }
}
