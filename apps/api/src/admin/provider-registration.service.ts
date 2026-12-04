import { Inject, Injectable, Logger, BadRequestException } from "@nestjs/common";
import { ProviderConfigKind, TokenTier } from "@pijarai/types";
import type { UpstreamProvider } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { CryptoService } from "../common/crypto.service";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";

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
 * Idempotent-ish: re-running creates a fresh node/connection and records the
 * new ids in the ProviderConfig status field, so an admin can re-register after
 * a key rotation.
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

  /** Register one tier. Master key must already exist in ProviderConfig. */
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

    const baseUrl = process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.com";
    const prefix = this.prefixFor(tier);
    const name = this.nodeNameFor(tier);

    // 1. Create the openai-compatible provider node pointing at WeizeRouter.
    const node = await this.upstream.createProviderNode({
      name,
      prefix,
      baseUrl: `${baseUrl}/v1`.replace(/\/v1\/v1$/, "/v1"),
      type: "openai-compatible",
      apiType: "chat",
    });

    // 2. Attach the master key as a connection under that node.
    const connection = await this.upstream.createProviderConnection({
      providerNodeId: node.id,
      name: `${name} master`,
      apiKey: masterKey,
    });

    // 3. Persist the registration result on the config row (status holds ids).
    const status = `registered:${node.id}:${connection.id}`;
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

    this.logger.log(`Registered ${tier}: node=${node.id} connection=${connection.id}`);
    return { tier, nodeId: node.id, connectionId: connection.id, baseUrl };
  }

  /** Register both tiers; returns per-tier results (partial failures reported). */
  async registerAll(): Promise<RegistrationResult> {
    const results: RegisteredProvider[] = [];
    const errors: Array<{ tier: TokenTier; error: string }> = [];
    for (const tier of [TokenTier.REGULAR, TokenTier.PREMIUM]) {
      try {
        results.push(await this.registerTier(tier));
      } catch (error) {
        errors.push({ tier, error: (error as Error).message });
      }
    }
    return { results, errors };
  }
}
