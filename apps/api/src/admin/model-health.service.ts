import { Inject, Injectable, Logger } from "@nestjs/common";
import type { UpstreamProvider } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { CryptoService } from "../common/crypto.service";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";

export interface ModelProbeResult {
  upstreamModelId: string;
  tier: string;
  status: "ok" | "revoked" | "auth_error" | "busy" | "upstream_error" | "timeout" | "no_key";
  statusCode: number | null;
  latencyMs: number;
  detail?: string;
}

/**
 * Probes enabled models with a single tiny non-streaming chat request, so an
 * admin can tell which models actually answer versus which are broken. Broken
 * models usually share one cause (e.g. a revoked WeizeRouter master key), so the
 * result is grouped and summarised by error class rather than per-model noise.
 */
@Injectable()
export class ModelHealthService {
  private readonly logger = new Logger(ModelHealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(UPSTREAM_PROVIDER) private readonly upstream: UpstreamProvider,
  ) {}

  /** Resolve a mirror key from any provisioned customer (used to reach 9Router). */
  private async resolveMirrorKey(): Promise<string | null> {
    const key = await this.prisma.nineRouterKey.findFirst({ orderBy: { createdAt: "asc" } });
    if (!key) return null;
    try {
      return this.crypto.decrypt(key.nrKeyCiphertext);
    } catch {
      return null;
    }
  }

  private async probeOne(
    upstreamModelId: string,
    tier: string,
    mirrorKey: string,
  ): Promise<ModelProbeResult> {
    const started = Date.now();
    try {
      await this.upstream.chat({
        mirrorKey,
        request: {
          model: upstreamModelId,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 1,
          stream: false,
        } as never,
      });
      return { upstreamModelId, tier, status: "ok", statusCode: 200, latencyMs: Date.now() - started };
    } catch (error) {
      const status = (error as { status?: number }).status ?? null;
      const detail = (error as Error).message ?? String(error);
      const lower = detail.toLowerCase();
      let statusResult: ModelProbeResult["status"] = "upstream_error";
      if (status === 401 || lower.includes("revoked") || lower.includes("dinonaktifkan")) {
        statusResult = lower.includes("revoked") || lower.includes("dinonaktifkan") ? "revoked" : "auth_error";
      } else if (status === 429 || lower.includes("busy") || lower.includes("antrean")) {
        statusResult = "busy";
      } else if (status === null && (lower.includes("timeout") || lower.includes("abort"))) {
        statusResult = "timeout";
      }
      return {
        upstreamModelId,
        tier,
        status: statusResult,
        statusCode: status,
        latencyMs: Date.now() - started,
        detail: detail.slice(0, 300),
      };
    }
  }

  /** Probe enabled models (optionally a filtered subset). */
  async probe(ids?: string[]): Promise<{
    results: ModelProbeResult[];
    summary: { ok: number; revoked: number; auth_error: number; busy: number; upstream_error: number; timeout: number; no_key: number };
  }> {
    const mirrorKey = await this.resolveMirrorKey();
    if (!mirrorKey) {
      return {
        results: [],
        summary: { ok: 0, revoked: 0, auth_error: 0, busy: 0, upstream_error: 0, timeout: 0, no_key: 1 },
      };
    }

    const models = await this.prisma.model.findMany({
      where: { enabled: true, ...(ids?.length ? { upstreamModelId: { in: ids } } : {}) },
      orderBy: [{ tier: "asc" }, { upstreamModelId: "asc" }],
    });

    const results: ModelProbeResult[] = [];
    // Probe in small batches to avoid hammering the upstream edge.
    const CONCURRENCY = 4;
    let cursor = 0;
    const key = mirrorKey;
    const probeOne = this.probeOne.bind(this);
    async function worker(): Promise<void> {
      for (;;) {
        const model = models[cursor++];
        if (!model) break;
        results.push(await probeOne(model.upstreamModelId, model.tier, key));
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

    const summary = { ok: 0, revoked: 0, auth_error: 0, busy: 0, upstream_error: 0, timeout: 0, no_key: 0 };
    for (const r of results) summary[r.status] += 1;
    return { results, summary };
  }
}
