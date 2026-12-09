import { Inject, Injectable, Logger } from "@nestjs/common";
import type { UpstreamProvider } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { CryptoService } from "../common/crypto.service";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";

export type ProbeStatus =
  | "ok"
  | "revoked"
  | "auth_error"
  | "busy"
  | "upstream_error"
  | "timeout"
  | "no_key";

export interface ModelProbeResult {
  upstreamModelId: string;
  tier: string;
  status: ProbeStatus;
  statusCode: number | null;
  latencyMs: number;
  detail?: string;
}

export interface HealthSummary {
  ok: number;
  revoked: number;
  auth_error: number;
  busy: number;
  upstream_error: number;
  timeout: number;
  no_key: number;
}

export interface HealthStatus {
  running: boolean;
  done: boolean;
  total: number;
  completed: number;
  startedAt: string | null;
  finishedAt: string | null;
  error?: string;
  results: ModelProbeResult[];
  summary: HealthSummary;
}

/** Max wall time per model probe. Beyond this the model is reported as timeout. */
const PER_MODEL_TIMEOUT_MS = 20_000;
const CONCURRENCY = 4;

const emptySummary = (): HealthSummary => ({
  ok: 0,
  revoked: 0,
  auth_error: 0,
  busy: 0,
  upstream_error: 0,
  timeout: 0,
  no_key: 0,
});

/**
 * Probes enabled models with a single tiny non-streaming chat request.
 *
 * The probe runs as a background job rather than inside the HTTP request: a
 * whole catalog takes minutes (some upstream models need ~9s, busy models retry
 * with backoff), which blows past any proxy timeout and made the button look
 * broken. The UI starts the job and polls `status()` for incremental progress.
 */
@Injectable()
export class ModelHealthService {
  private readonly logger = new Logger(ModelHealthService.name);
  private job: HealthStatus | null = null;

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

  private classify(error: unknown): { status: ProbeStatus; statusCode: number | null; detail: string } {
    const statusCode = (error as { status?: number }).status ?? null;
    const detail = (error as Error).message ?? String(error);
    const lower = detail.toLowerCase();
    let status: ProbeStatus = "upstream_error";
    if (statusCode === 401 || lower.includes("revoked") || lower.includes("dinonaktifkan")) {
      status = lower.includes("revoked") || lower.includes("dinonaktifkan") ? "revoked" : "auth_error";
    } else if (statusCode === 403 && (lower.includes("reseller") || lower.includes("akses ditolak"))) {
      // Account/plan restriction, not a broken model.
      status = "auth_error";
    } else if (statusCode === 429 || lower.includes("busy") || lower.includes("sibuk") || lower.includes("antrean")) {
      status = "busy";
    } else if (lower.includes("aborted") || lower.includes("timeout")) {
      status = "timeout";
    }
    return { status, statusCode, detail };
  }

  private async probeOne(
    upstreamModelId: string,
    tier: string,
    mirrorKey: string,
  ): Promise<ModelProbeResult> {
    const started = Date.now();
    // Cap each probe so one slow/busy model cannot stall the whole job.
    const signal = AbortSignal.timeout(PER_MODEL_TIMEOUT_MS);
    try {
      await this.upstream.chat({
        mirrorKey,
        request: {
          model: upstreamModelId,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 1,
          stream: false,
        } as never,
        signal,
      });
      return { upstreamModelId, tier, status: "ok", statusCode: 200, latencyMs: Date.now() - started };
    } catch (error) {
      const { status, statusCode, detail } = this.classify(error);
      return {
        upstreamModelId,
        tier,
        status,
        statusCode,
        latencyMs: Date.now() - started,
        detail: detail.slice(0, 300),
      };
    }
  }

  /**
   * Start a background probe. If one is already running it is reused, so
   * double-clicking the button does not fan out two catalog sweeps.
   */
  async start(): Promise<HealthStatus> {
    if (this.job && this.job.running) return this.snapshot();
    const mirrorKey = await this.resolveMirrorKey();
    const models = await this.prisma.model.findMany({
      where: { enabled: true },
      orderBy: [{ tier: "asc" }, { upstreamModelId: "asc" }],
    });

    if (!mirrorKey) {
      const job: HealthStatus = {
        running: false,
        done: true,
        total: 0,
        completed: 0,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        error: "no_key",
        results: [],
        summary: { ...emptySummary(), no_key: 1 },
      };
      this.job = job;
      return this.snapshot();
    }

    const job: HealthStatus = {
      running: true,
      done: false,
      total: models.length,
      completed: 0,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      results: [],
      summary: emptySummary(),
    };
    this.job = job;

    // Fire and forget; the UI polls status().
    void this.run(job, models, mirrorKey).catch((error) => {
      job.running = false;
      job.done = true;
      job.error = (error as Error).message ?? "probe failed";
      job.finishedAt = new Date().toISOString();
      this.logger.error(`Model health probe crashed: ${(error as Error).message}`);
    });

    return this.snapshot();
  }

  private async run(
    job: HealthStatus,
    models: Array<{ upstreamModelId: string; tier: string }>,
    mirrorKey: string,
  ): Promise<void> {
    let cursor = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const model = models[cursor++];
        if (!model) break;
        const result = await this.probeOne(model.upstreamModelId, model.tier, mirrorKey);
        // Only report the model if this is still the active job (a newer run
        // supersedes stragglers from an older one).
        if (this.job === job) {
          job.results.push(result);
          job.completed += 1;
          job.summary[result.status] += 1;
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, models.length) }, () => worker()),
    );
    if (this.job === job) {
      job.running = false;
      job.done = true;
      job.finishedAt = new Date().toISOString();
    }
  }

  status(): HealthStatus {
    if (!this.job) {
      return {
        running: false,
        done: false,
        total: 0,
        completed: 0,
        startedAt: null,
        finishedAt: null,
        results: [],
        summary: emptySummary(),
      };
    }
    return this.snapshot();
  }

  private snapshot(): HealthStatus {
    const job = this.job as HealthStatus;
    return { ...job, results: [...job.results], summary: { ...job.summary } };
  }
}
