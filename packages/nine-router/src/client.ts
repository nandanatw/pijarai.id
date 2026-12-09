import {
  TokenTier,
  type ChatCompletionRequest,
  type CreateProviderConnectionInput,
  type CreateProviderNodeInput,
  type CreatedKey,
  type CreateKeyInput,
  type ProviderNode,
  type RequestDetailFilter,
  type UpstreamChunk,
  type UpstreamHealth,
  type UpstreamModel,
  type UpstreamRequestDetail,
  type UpstreamUsageSnapshot,
  type UpdateKeyAccessInput,
  type UsageCounts,
} from "@pijarai/types";
import type { UpstreamProvider } from "@pijarai/upstream";
import { NineRouterAuth, type NineRouterAuthOptions } from "./auth";
import { mapUsageSnapshot } from "./usage-mapper";

export interface NineRouterClientOptions extends NineRouterAuthOptions {
  /** Verified router-added chat response padding; 0 disables normalization. */
  usageBufferTokens?: number;
  /** Optional bearer used for the public `/v1` LLM path (mirror keys are passed per-request). */
  defaultMirrorKey?: string;
  timeoutMs?: number;
  /** Retries for transient upstream failures (busy/429/5xx). Default 3. */
  maxRetries?: number;
  /** Base backoff delay in ms (exponential + jitter). Default 500. */
  retryBaseDelayMs?: number;
  /**
   * Real upstream catalog source (WeizeRouter). 9Router's `/api/models` lists
   * providers 9Router knows about, which is NOT the same set/namespace the
   * WeizeRouter edge accepts (`wz/...`, `claude-*`, `gpt-*`, `cx/*`, `ag/*`).
   * When configured, `listModels` reads this `/v1/models` and uses
   * `product_tier` for REGULAR/PREMIUM. A resolver lets the caller read the
   * current master key from the database (rotations need no restart).
   */
  catalog?: () => Promise<{
    baseUrl: string;
    apiKey: string;
    /** 9Router connection prefixes used to route each tier to the upstream edge. */
    regularPrefix?: string;
    premiumPrefix?: string;
  } | undefined>;
}

/**
 * Typed HTTP client against a 9Router instance. All calls go through the
 * official HTTP API — PijarAI never touches 9Router's SQLite database.
 */
export class NineRouterClient implements UpstreamProvider {
  private readonly baseUrl: string;
  private readonly auth: NineRouterAuth;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly options: NineRouterClientOptions;

  constructor(options: NineRouterClientOptions) {
    if (!Number.isSafeInteger(options.usageBufferTokens ?? 0) || (options.usageBufferTokens ?? 0) < 0) {
      throw new Error("Invalid NINEROUTER_USAGE_BUFFER_TOKENS");
    }
    this.options = options;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.auth = new NineRouterAuth(options);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.maxRetries = options.maxRetries ?? 3;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 500;
  }

  /**
   * POST a JSON body to the upstream LLM path with retry/backoff for TRANSIENT
   * failures only (HTTP 429, 5xx, network errors, or the WeizeRouter
   * `wz_engine_busy` load message). 4xx client errors (400/401/403/402) are
   * never retried. Retries are safe here because the request has not produced a
   * billable response yet — billing holds/settles in the gateway around this.
   */
  private async postWithRetry(
    url: string,
    init: RequestInit,
    label: string,
  ): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      if (init.signal?.aborted) throw new Error(`${label} aborted (timeout)`);
      try {
        const response = await this.fetchImpl(url, init);
        if (response.ok) return response;

        const text = await response.text().catch(() => "");
        const retriable = isTransient(response.status, text);
        if (!retriable || attempt === this.maxRetries) {
          throw new UpstreamError(response.status, text);
        }
        lastError = new UpstreamError(response.status, text);
      } catch (error) {
        if (error instanceof UpstreamError) throw error;
        // An aborted fetch (caller timeout/cancel) must never be retried.
        // AbortSignal.timeout rejects as TimeoutError; explicit abort as AbortError.
        if (init.signal?.aborted || (error as Error)?.name === "AbortError" || (error as Error)?.name === "TimeoutError") {
          throw new Error(`${label} aborted (timeout)`);
        }
        // Network/timeout errors are retriable.
        lastError = error;
        if (attempt === this.maxRetries) throw error;
      }
      // Exponential backoff with jitter.
      const delay = this.retryBaseDelayMs * 2 ** attempt + Math.floor(Math.random() * 250);
      await sleep(delay);
    }
    throw lastError instanceof Error ? lastError : new Error(`${label} failed`);
  }

  private async adminFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const headers = await this.auth.getAuthHeaders();
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...headers, ...(init.headers ?? {}) },
      signal: init.signal ?? AbortSignal.timeout(15_000),
    });
    if (response.status === 401 && retry && !this.auth.usesCliToken) {
      this.auth.invalidate();
      await this.auth.getSessionCookie(true);
      return this.adminFetch(path, init, false);
    }
    return response;
  }

  private async json<T>(response: Response, label: string): Promise<T> {
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`9Router ${label} failed (${response.status}): ${text.slice(0, 300)}`);
    }
    return (await response.json()) as T;
  }

  // ── LLM proxy path ─────────────────────────────────────────

  async *streamChat(options: {
    mirrorKey: string;
    request: ChatCompletionRequest;
    signal?: AbortSignal;
  }): AsyncIterable<UpstreamChunk> {
    const body = { ...options.request, stream: true, stream_options: { include_usage: true } };
    // Retry only the initial connection; once bytes start flowing a retry would
    // duplicate output, so we never retry mid-stream.
    const response = await this.postWithRetry(
      `${this.baseUrl}/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.mirrorKey}`,
        },
        body: JSON.stringify(body),
        signal: options.signal,
      },
      "streamChat",
    );

    if (!response.body) {
      throw new UpstreamError(response.status, "no response body");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") {
          yield { data: "[DONE]", done: true };
          continue;
        }
        const normalized = this.normalizeChatUsage(data, true);
        const usage = extractUsage(normalized);
        yield { data: normalized, usage, done: false };
      }
    }
    buffer += decoder.decode();
    const tail = buffer.trim();
    if (tail.startsWith("data:")) {
      const data = tail.slice(5).trim();
      if (data === "[DONE]") yield { data, done: true };
      else {
        const normalized = this.normalizeChatUsage(data, true);
        yield { data: normalized, usage: extractUsage(normalized), done: false };
      }
    }
  }

  async chat(options: {
    mirrorKey: string;
    request: ChatCompletionRequest;
    signal?: AbortSignal;
  }): Promise<{ body: unknown; usage: UsageCounts | null }> {
    const response = await this.postWithRetry(
      `${this.baseUrl}/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.mirrorKey}`,
        },
        body: JSON.stringify({ ...options.request, stream: false }),
        signal: options.signal,
      },
      "chat",
    );
    const rawBody = await this.json<Record<string, unknown>>(response, "chat");
    const body = JSON.parse(this.normalizeChatUsage(JSON.stringify(rawBody), false)) as Record<string, unknown>;
    const usage = extractUsage(JSON.stringify(body));
    return { body, usage };
  }

  private normalizeChatUsage(data: string, streaming: boolean): string {
    const padding = this.options.usageBufferTokens ?? 0;
    if (padding === 0) return data;
    let parsed: { usage?: Record<string, unknown>; choices?: Array<{ finish_reason?: string | null }> };
    try { parsed = JSON.parse(data); } catch { return data; }
    const usage = parsed?.usage;
    // Deployed 9Router pads nonstream responses and finish chunks only. Its
    // usage-only chunks are unchanged. Estimated counts have ambiguous origins
    // (including upstream estimates), so never subtract from those blindly.
    if (!usage || usage.estimated === true || (streaming && !parsed.choices?.[0]?.finish_reason)) return data;
    const prompt = usage.prompt_tokens;
    const completion = usage.completion_tokens;
    if (typeof prompt !== "number" || typeof completion !== "number" || prompt < padding) return data;
    usage.prompt_tokens = prompt - padding;
    usage.total_tokens = prompt - padding + completion;
    return JSON.stringify(parsed);
  }

  async proxyJson(options: {
    path: string;
    mirrorKey: string;
    body: unknown;
    signal?: AbortSignal;
  }): Promise<{ body: unknown; usage: UsageCounts | null }> {
    const response = await this.postWithRetry(
      `${this.baseUrl}${options.path}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.mirrorKey}`,
        },
        body: JSON.stringify(options.body ?? {}),
        signal: options.signal,
      },
      "proxyJson",
    );
    const body = await this.json<Record<string, unknown>>(response, "proxyJson");
    const usage = extractUsage(JSON.stringify(body));
    return { body, usage };
  }

  async *proxyStream(options: {
    path: string;
    mirrorKey: string;
    body: unknown;
    signal?: AbortSignal;
  }): AsyncIterable<UpstreamChunk> {
    const response = await this.postWithRetry(
      `${this.baseUrl}${options.path}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.mirrorKey}`,
        },
        body: JSON.stringify({ ...(options.body as Record<string, unknown>), stream: true }),
        signal: options.signal,
      },
      "proxyStream",
    );
    if (!response.body) {
      throw new UpstreamError(response.status, "no response body");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") {
          yield { data: "[DONE]", done: true };
          continue;
        }
        yield { data, usage: extractUsage(data), done: false };
      }
    }
  }

  // ── Catalog / usage ────────────────────────────────────────

  async listModels(): Promise<UpstreamModel[]> {
    // Prefer the real upstream catalog: it is the source of truth for the model
    // ids the edge will actually accept and for each model's product tier.
    const catalog = this.options.catalog ? await this.options.catalog() : undefined;
    if (catalog?.apiKey) {
      return this.listCatalogModels(catalog);
    }
    const response = await this.adminFetch("/api/models");
    const payload = await this.json<Record<string, unknown>>(response, "listModels");
    const list = (payload.models ?? payload.data ?? payload) as unknown[];
    if (!Array.isArray(list)) return [];
    return list.map((item) => {
      const record = item as Record<string, unknown>;
      // 9Router catalog entries carry `model` (+ `provider`/`fullModel`), not `id`.
      // Prefer `fullModel` so the routed id is unambiguous, then `model`.
      const id = String(record.fullModel ?? record.model ?? record.id ?? "");
      return {
        id,
        provider: String(record.provider ?? ""),
        displayName: String(record.name ?? record.displayName ?? id),
        tier: inferTier(record),
        multiplier: typeof record.multiplier === "number" ? record.multiplier : 1,
        contextWindow: typeof record.contextWindow === "number" ? record.contextWindow : null,
        maxOutput: typeof record.maxOutput === "number" ? record.maxOutput : null,
        enabled: record.disabled !== true,
      };
    });
  }

  /** Read the real upstream `/v1/models` (WeizeRouter) and map product_tier to a TokenTier. */
  private async listCatalogModels(catalog: {
    baseUrl: string;
    apiKey: string;
    regularPrefix?: string;
    premiumPrefix?: string;
  }): Promise<UpstreamModel[]> {
    const base = catalog.baseUrl.replace(/\/+$/, "");
    const response = await this.fetchImpl(`${base}/v1/models`, {
      headers: { authorization: `Bearer ${catalog.apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Upstream catalog failed (${response.status}): ${text.slice(0, 200)}`);
    }
    const payload = (await response.json()) as { data?: Array<Record<string, unknown>> };
    const list = payload.data ?? [];
    return list
      .map((record): UpstreamModel | null => {
        const rawId = String(record.id ?? "");
        if (!rawId) return null;
        // Only chat models are routable by our gateway. WeizeRouter also lists
        // non-chat entries (product_tier "audio" with endpoint /v1/audio/speech,
        // image, etc.); those would surface as broken chat models, so skip them.
        const productTier = String(record.product_tier ?? "").toLowerCase();
        if (productTier !== "regular" && productTier !== "premium") return null;
        const tier = productTier === "premium" ? TokenTier.PREMIUM : TokenTier.REGULAR;
        // 9Router routes `prefix/upstreamModelId`, where prefix is the provider
        // connection's registered name. Prefix by tier so the request reaches the
        // correct WeizeRouter connection.
        const prefix = tier === TokenTier.PREMIUM ? catalog.premiumPrefix : catalog.regularPrefix;
        const caps = (record.caps ?? {}) as Record<string, unknown>;
        // WeizeRouter reports the real debit multiplier per model (premium models
        // carry e.g. 2–22; regular models omit it and default to 1). Billing must
        // match the upstream debit, so carry it through instead of forcing 1.
        const multiplier =
          typeof record.multiplier === "number" && Number.isFinite(record.multiplier) && record.multiplier > 0
            ? record.multiplier
            : 1;
        return {
          id: prefix ? `${prefix}/${rawId}` : rawId,
          provider: String(record.owned_by ?? ""),
          displayName: rawId,
          tier,
          multiplier,
          contextWindow: typeof caps.contextWindow === "number" ? caps.contextWindow : null,
          maxOutput: typeof caps.maxOutput === "number" ? caps.maxOutput : null,
          enabled: true,
        };
      })
      .filter((m): m is UpstreamModel => m !== null);
  }

  async getUsageStats(period: string): Promise<UpstreamUsageSnapshot> {
    const response = await this.adminFetch(`/api/usage/stats?period=${encodeURIComponent(period)}`);
    const payload = await this.json<unknown>(response, "getUsageStats");
    return mapUsageSnapshot(payload, period);
  }

  async getRequestDetails(filter: RequestDetailFilter): Promise<UpstreamRequestDetail[]> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filter)) {
      if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
    }
    const response = await this.adminFetch(`/api/usage/request-details?${params.toString()}`);
    const payload = await this.json<Record<string, unknown>>(response, "getRequestDetails");
    const list = (payload.requests ?? payload.data ?? payload) as unknown[];
    if (!Array.isArray(list)) return [];
    return list.map((item) => {
      const record = item as Record<string, unknown>;
      return {
        requestId: String(record.requestId ?? record.id ?? ""),
        provider: String(record.provider ?? ""),
        model: String(record.model ?? record.rawModel ?? ""),
        status: String(record.status ?? ""),
        promptTokens: numberOrZero(record.promptTokens),
        completionTokens: numberOrZero(record.completionTokens),
        cachedTokens: numberOrZero(record.cachedTokens),
        latencyMs: numberOrZero(record.latencyMs),
        createdAt: String(record.createdAt ?? record.timestamp ?? ""),
      };
    });
  }

  async health(): Promise<UpstreamHealth> {
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/health`);
      return { ok: response.ok, detail: `status=${response.status}` };
    } catch (error) {
      return { ok: false, detail: (error as Error).message };
    }
  }

  // ── Admin mirror-key lifecycle ─────────────────────────────

  async createKey(input: CreateKeyInput): Promise<CreatedKey> {
    const response = await this.adminFetch("/api/keys", {
      method: "POST",
      body: JSON.stringify({ name: input.name }),
    });
    const payload = await this.json<{ id: string; key: string; name: string }>(response, "createKey");
    return { id: payload.id, key: payload.key, name: payload.name };
  }

  async updateKeyAccess(input: UpdateKeyAccessInput): Promise<void> {
    const body: Record<string, unknown> = { access: input.access };
    if (typeof input.isActive === "boolean") body.isActive = input.isActive;
    const response = await this.adminFetch(`/api/keys/${encodeURIComponent(input.keyId)}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
    await this.json(response, "updateKeyAccess");
  }

  async deleteKey(keyId: string): Promise<void> {
    const response = await this.adminFetch(`/api/keys/${encodeURIComponent(keyId)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      throw new Error(`9Router deleteKey failed (${response.status})`);
    }
  }

  async listKeys(): Promise<Array<{ id: string; key: string; name: string; isActive: boolean }>> {
    const response = await this.adminFetch("/api/keys");
    const payload = await this.json<{ keys: unknown[] }>(response, "listKeys");
    const keys = Array.isArray(payload.keys) ? payload.keys : [];
    return keys.map((item) => {
      const record = item as Record<string, unknown>;
      return {
        id: String(record.id ?? ""),
        key: String(record.key ?? ""),
        name: String(record.name ?? ""),
        isActive: record.isActive !== false,
      };
    });
  }

  // ── Admin provider registration ────────────────────────────

  async createProviderNode(input: CreateProviderNodeInput): Promise<ProviderNode> {
    const response = await this.adminFetch("/api/provider-nodes", {
      method: "POST",
      body: JSON.stringify({
        name: input.name,
        prefix: input.prefix,
        baseUrl: input.baseUrl,
        type: input.type,
        ...(input.apiType ? { apiType: input.apiType } : {}),
      }),
    });
    const payload = await this.json<{ node: Record<string, unknown> }>(response, "createProviderNode");
    const node = payload.node ?? {};
    return {
      id: String(node.id ?? ""),
      name: String(node.name ?? input.name),
      prefix: String(node.prefix ?? input.prefix),
      baseUrl: String(node.baseUrl ?? input.baseUrl),
      type: String(node.type ?? input.type),
    };
  }

  async createProviderConnection(
    input: CreateProviderConnectionInput,
  ): Promise<{ id: string; name: string }> {
    const response = await this.adminFetch("/api/providers", {
      method: "POST",
      body: JSON.stringify({
        provider: input.providerNodeId,
        name: input.name,
        apiKey: input.apiKey,
        priority: input.priority ?? 1,
      }),
    });
    const payload = await this.json<{ connection: Record<string, unknown> }>(
      response,
      "createProviderConnection",
    );
    const connection = payload.connection ?? {};
    return { id: String(connection.id ?? ""), name: String(connection.name ?? input.name) };
  }

  async updateProviderConnectionKey(connectionId: string, apiKey: string): Promise<boolean> {
    const response = await this.adminFetch(`/api/providers/${encodeURIComponent(connectionId)}`, {
      method: "PUT",
      body: JSON.stringify({ apiKey }),
    });
    if (response.status === 404) return false;
    await this.json(response, "updateProviderConnectionKey");
    return true;
  }
}

export class UpstreamError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
  ) {
    super(`upstream ${status}: ${detail.slice(0, 200)}`);
    this.name = "UpstreamError";
  }
}

export function extractUsage(data: string): UsageCounts | null {
  try {
    const parsed = JSON.parse(data) as Record<string, unknown>;
    const usage = parsed.usage as Record<string, unknown> | undefined;
    if (!usage) return null;
    // Anthropic-style and OpenAI Responses-style responses report
    // input_tokens/output_tokens instead of prompt_tokens/completion_tokens.
    // Without this mapping those surfaces bill zero.
    const promptTokens =
      numberOrZero(usage.prompt_tokens) || numberOrZero(usage.input_tokens);
    const completionTokens =
      numberOrZero(usage.completion_tokens) || numberOrZero(usage.output_tokens);
    const details = usage.prompt_tokens_details as Record<string, unknown> | undefined;
    const cachedTokens =
      numberOrZero(details?.cached_tokens) ||
      numberOrZero((usage.input_tokens_details as Record<string, unknown> | undefined)?.cached_tokens);
    const total =
      numberOrZero(usage.total_tokens) ||
      (numberOrZero(usage.input_tokens) + numberOrZero(usage.output_tokens)) ||
      promptTokens + completionTokens;
    return {
      promptTokens,
      completionTokens,
      cachedTokens,
      totalTokens: total || promptTokens + completionTokens,
      ...(usage.estimated === true ? { estimated: true } : {}),
    };
  } catch {
    return null;
  }
}

function inferTier(record: Record<string, unknown>): TokenTier {
  const raw = String(record.tier ?? "").toUpperCase();
  if (raw === TokenTier.PREMIUM) return TokenTier.PREMIUM;
  const provider = String(record.provider ?? "").toLowerCase();
  return provider.includes("premium") ? TokenTier.PREMIUM : TokenTier.REGULAR;
}

/**
 * Decide whether an upstream failure is transient (safe to retry). Retriable:
 * HTTP 429, 5xx, and WeizeRouter's `wz_engine_busy` / high-load messages.
 * Never retriable: 400/401/403/402 (bad request, auth, permission, no balance).
 */
function isTransient(status: number, body: string): boolean {
  if (status === 429) return true;
  if (status >= 500 && status <= 599) return true;
  const lower = body.toLowerCase();
  return (
    lower.includes("wz_engine_busy") ||
    lower.includes("server_load_busy") ||
    lower.includes("antrean beban tinggi") ||
    lower.includes("high load")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function numberOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
