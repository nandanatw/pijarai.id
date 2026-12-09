import { createHash, randomUUID } from "node:crypto";
import {
  TokenTier,
  type ChatCompletionRequest,
  type CreatedKey,
  type CreateKeyInput,
  type RequestDetailFilter,
  type UpstreamChunk,
  type UpstreamHealth,
  type UpstreamModel,
  type UpstreamRequestDetail,
  type UpstreamUsageByApiKey,
  type UpstreamUsageSnapshot,
  type UpdateKeyAccessInput,
  type UsageCounts,
  type CreateProviderConnectionInput,
  type CreateProviderNodeInput,
  type ProviderNode,
} from "@pijarai/types";
import type { UpstreamProvider } from "./provider";

/**
 * Deterministic synthetic upstream used for all dev/test without a WeizeRouter
 * master key. It mirrors the 9Router/OpenAI shapes so the gateway, billing and
 * reconciliation paths are exercised end-to-end.
 *
 * Usage estimation mirrors 9Router's fallback conventions:
 *   input  = ceil(JSON.stringify(body).length / 4)
 *   output = floor(contentLength / 4)
 * and — deliberately — the 2000-token estimation buffer is applied on the
 * fallback path so reconciliation offsets are exercised in dev too.
 */
export const ESTIMATION_BUFFER_TOKENS = 2000;

export interface MockUpstreamOptions {
  /** Deterministic seed prefix for synthetic key generation. */
  keyPrefix?: string;
  /** When true (default), apply the 9Router 2000-token estimation buffer. */
  applyEstimationBuffer?: boolean;
}

interface MockKeyRecord {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
  access: { restricted: boolean; allow: string[] };
}

const MOCK_MODELS: UpstreamModel[] = [
  {
    id: "mimo-7b",
    provider: "weizerouter-regular",
    displayName: "MiMo 7B",
    tier: TokenTier.REGULAR,
    multiplier: 1,
    contextWindow: 32768,
    maxOutput: 4096,
    enabled: true,
  },
  {
    id: "qwen2.5-72b",
    provider: "weizerouter-regular",
    displayName: "Qwen2.5 72B",
    tier: TokenTier.REGULAR,
    multiplier: 1.5,
    contextWindow: 131072,
    maxOutput: 8192,
    enabled: true,
  },
  {
    id: "deepseek-v3",
    provider: "weizerouter-regular",
    displayName: "DeepSeek V3",
    tier: TokenTier.REGULAR,
    multiplier: 2,
    contextWindow: 65536,
    maxOutput: 8192,
    enabled: true,
  },
  {
    id: "claude-sonnet-4.5",
    provider: "weizerouter-premium",
    displayName: "Claude Sonnet 4.5",
    tier: TokenTier.PREMIUM,
    multiplier: 5,
    contextWindow: 200000,
    maxOutput: 8192,
    enabled: true,
  },
  {
    id: "gpt-6",
    provider: "weizerouter-premium",
    displayName: "GPT-6",
    tier: TokenTier.PREMIUM,
    multiplier: 6,
    contextWindow: 128000,
    maxOutput: 16384,
    enabled: true,
  },
  {
    id: "gemini-3-high",
    provider: "weizerouter-premium",
    displayName: "Gemini 3 High",
    tier: TokenTier.PREMIUM,
    multiplier: 4,
    contextWindow: 1000000,
    maxOutput: 16384,
    enabled: true,
  },
];

export class MockUpstream implements UpstreamProvider {
  private readonly keys = new Map<string, MockKeyRecord>();
  private readonly requestLog: UpstreamRequestDetail[] = [];
  private readonly keyPrefix: string;
  private readonly applyEstimationBuffer: boolean;

  constructor(options: MockUpstreamOptions = {}) {
    this.keyPrefix = options.keyPrefix ?? "mock";
    this.applyEstimationBuffer = options.applyEstimationBuffer ?? true;
  }

  private estimateInputTokens(request: ChatCompletionRequest): number {
    const body = JSON.stringify(request);
    return Math.ceil(body.length / 4);
  }

  private estimateOutputTokens(content: string): number {
    return Math.floor(content.length / 4);
  }

  /** 9Router applies a fixed 2000-token buffer on the estimation path. */
  private withBuffer(counts: UsageCounts): UsageCounts {
    if (!this.applyEstimationBuffer) return counts;
    const promptTokens = counts.promptTokens + ESTIMATION_BUFFER_TOKENS;
    return {
      promptTokens,
      completionTokens: counts.completionTokens,
      cachedTokens: counts.cachedTokens,
      totalTokens: promptTokens + counts.completionTokens,
    };
  }

  private syntheticReply(request: ChatCompletionRequest): string {
    const lastUser = [...request.messages].reverse().find((m) => m.role === "user");
    const promptText =
      typeof lastUser?.content === "string" ? lastUser.content : JSON.stringify(lastUser?.content ?? "");
    const snippet = promptText.slice(0, 120);
    return `[mock:${request.model}] Balasan sintetis untuk: "${snippet}". ` +
      `Ini respons deterministik dari MockUpstream PijarAI.`;
  }

  private resolveUsage(request: ChatCompletionRequest, reply: string): UsageCounts {
    const estimated = this.withBuffer({
      promptTokens: this.estimateInputTokens(request),
      completionTokens: this.estimateOutputTokens(reply),
      cachedTokens: 0,
      totalTokens: 0,
    });
    return { ...estimated, totalTokens: estimated.promptTokens + estimated.completionTokens };
  }

  private recordRequest(
    request: ChatCompletionRequest,
    usage: UsageCounts,
    status: string,
    startedAt: number,
  ): void {
    this.requestLog.push({
      requestId: randomUUID(),
      provider: MOCK_MODELS.find((m) => m.id === request.model)?.provider ?? "weizerouter-regular",
      model: request.model,
      status,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      cachedTokens: usage.cachedTokens,
      latencyMs: Date.now() - startedAt,
      createdAt: new Date().toISOString(),
    });
    if (this.requestLog.length > 1000) this.requestLog.shift();
  }

  async *streamChat(options: {
    mirrorKey: string;
    request: ChatCompletionRequest;
    signal?: AbortSignal;
  }): AsyncIterable<UpstreamChunk> {
    const startedAt = Date.now();
    const reply = this.syntheticReply(options.request);
    const usage = this.resolveUsage(options.request, reply);
    const id = `chatcmpl-${randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);

    const words = reply.split(" ");
    for (const word of words) {
      if (options.signal?.aborted) break;
      const piece = `${word} `;
      const chunk = {
        id,
        object: "chat.completion.chunk",
        created,
        model: options.request.model,
        choices: [{ index: 0, delta: { content: piece }, finish_reason: null }],
      };
      yield { data: JSON.stringify(chunk), done: false };
    }

    const finalChunk = {
      id,
      object: "chat.completion.chunk",
      created,
      model: options.request.model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage,
    };
    yield { data: JSON.stringify(finalChunk), usage, done: false };
    yield { data: "[DONE]", done: true };

    this.recordRequest(options.request, usage, "success", startedAt);
  }

  async chat(options: {
    mirrorKey: string;
    request: ChatCompletionRequest;
    signal?: AbortSignal;
  }): Promise<{ body: unknown; usage: UsageCounts | null }> {
    const startedAt = Date.now();
    const reply = this.syntheticReply(options.request);
    const usage = this.resolveUsage(options.request, reply);
    const body = {
      id: `chatcmpl-${randomUUID()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: options.request.model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: reply },
          finish_reason: "stop",
        },
      ],
      usage: {
        prompt_tokens: usage.promptTokens,
        completion_tokens: usage.completionTokens,
        total_tokens: usage.totalTokens,
        prompt_tokens_details: { cached_tokens: usage.cachedTokens },
      },
    };
    this.recordRequest(options.request, usage, "success", startedAt);
    return { body, usage };
  }

  async proxyJson(options: {
    path: string;
    mirrorKey: string;
    body: unknown;
    signal?: AbortSignal;
  }): Promise<{ body: unknown; usage: UsageCounts | null }> {
    const startedAt = Date.now();
    const payload = (options.body ?? {}) as Record<string, unknown>;
    const model = String(payload.model ?? "mimo-7b");

    if (options.path.includes("embeddings")) {
      const input = payload.input;
      const text = Array.isArray(input) ? input.join(" ") : String(input ?? "");
      const usage = this.withBuffer({
        promptTokens: this.estimateInputTokens({ model, messages: [] } as ChatCompletionRequest),
        completionTokens: 0,
        cachedTokens: 0,
        totalTokens: 0,
      });
      usage.totalTokens = usage.promptTokens;
      const body = {
        object: "list",
        data: [{ object: "embedding", index: 0, embedding: syntheticEmbedding(text) }],
        model,
        usage: { prompt_tokens: usage.promptTokens, total_tokens: usage.totalTokens },
      };
      this.recordRequest({ model, messages: [] } as ChatCompletionRequest, usage, "success", startedAt);
      return { body, usage };
    }

    // /v1/responses and Anthropic /v1/messages → synthesize a text reply.
    const request = { model, messages: payload.messages as ChatCompletionRequest["messages"] ?? [] };
    const reply = this.syntheticReply(request as ChatCompletionRequest);
    const usage = this.resolveUsage(request as ChatCompletionRequest, reply);
    const body = {
      id: `${options.path.includes("messages") ? "msg" : "resp"}_${randomUUID()}`,
      type: options.path.includes("messages") ? "message" : "response",
      model,
      content: [{ type: "text", text: reply }],
      output_text: reply,
      usage: {
        input_tokens: usage.promptTokens,
        output_tokens: usage.completionTokens,
        prompt_tokens: usage.promptTokens,
        completion_tokens: usage.completionTokens,
        total_tokens: usage.totalTokens,
      },
    };
    this.recordRequest(request as ChatCompletionRequest, usage, "success", startedAt);
    return { body, usage };
  }

  async *proxyStream(options: {
    path: string;
    mirrorKey: string;
    body: unknown;
    signal?: AbortSignal;
  }): AsyncIterable<UpstreamChunk> {
    const startedAt = Date.now();
    const payload = (options.body ?? {}) as Record<string, unknown>;
    const model = String(payload.model ?? "mimo-7b");
    const request = { model, messages: payload.messages as ChatCompletionRequest["messages"] ?? [] };
    const reply = this.syntheticReply(request as ChatCompletionRequest);
    const usage = this.resolveUsage(request as ChatCompletionRequest, reply);
    const id = `msg_${randomUUID()}`;
    for (const word of reply.split(" ")) {
      if (options.signal?.aborted) break;
      yield { data: JSON.stringify({ id, type: "content_block_delta", delta: { text: `${word} ` } }), done: false };
    }
    yield { data: JSON.stringify({ id, type: "message_delta", usage }), usage, done: false };
    yield { data: "[DONE]", done: true };
    this.recordRequest(request as ChatCompletionRequest, usage, "success", startedAt);
  }

  async listModels(): Promise<UpstreamModel[]> {
    return MOCK_MODELS.map((m) => ({ ...m }));
  }

  async getUsageStats(period: string): Promise<UpstreamUsageSnapshot> {
    const totals = { requests: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, cost: 0 };
    const byApiKeyMap = new Map<string, UpstreamUsageByApiKey>();

    for (const detail of this.requestLog) {
      totals.requests += 1;
      totals.promptTokens += detail.promptTokens;
      totals.completionTokens += detail.completionTokens;
      totals.cachedTokens += detail.cachedTokens;

      // 9Router keys byApiKey by the composite "apiKey|model|provider".
      const composite = `mirror|${detail.model}|${detail.provider}`;
      const existing = byApiKeyMap.get(composite);
      if (existing) {
        existing.requests += 1;
        existing.promptTokens += detail.promptTokens;
        existing.completionTokens += detail.completionTokens;
        existing.cachedTokens += detail.cachedTokens;
      } else {
        byApiKeyMap.set(composite, {
          apiKey: "mirror",
          apiKeyMasked: "mirror********************mirror",
          keyName: "mock-mirror",
          rawModel: detail.model,
          provider: detail.provider,
          requests: 1,
          promptTokens: detail.promptTokens,
          completionTokens: detail.completionTokens,
          cachedTokens: detail.cachedTokens,
          cost: 0,
          lastUsed: detail.createdAt,
        });
      }
    }

    return {
      totals,
      byApiKey: [...byApiKeyMap.values()],
      period,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getRequestDetails(filter: RequestDetailFilter): Promise<UpstreamRequestDetail[]> {
    let rows = [...this.requestLog];
    if (filter.provider) rows = rows.filter((r) => r.provider === filter.provider);
    if (filter.model) rows = rows.filter((r) => r.model === filter.model);
    if (filter.status) rows = rows.filter((r) => r.status === filter.status);
    if (filter.limit) rows = rows.slice(-filter.limit);
    return rows;
  }

  async health(): Promise<UpstreamHealth> {
    return { ok: true, detail: "mock upstream" };
  }

  async createKey(input: CreateKeyInput): Promise<CreatedKey> {
    const id = randomUUID();
    const crc = createHash("sha256").update(`${this.keyPrefix}:${id}`).digest("hex").slice(0, 8);
    const key = `sk-${this.keyPrefix}-${id.slice(0, 8)}-${crc}`;
    this.keys.set(id, {
      id,
      key,
      name: input.name,
      isActive: true,
      access: { restricted: false, allow: [] },
    });
    return { id, key, name: input.name };
  }

  async updateKeyAccess(input: UpdateKeyAccessInput): Promise<void> {
    const record = this.keys.get(input.keyId);
    if (!record) throw new Error(`mock key not found: ${input.keyId}`);
    record.access = input.access;
    if (typeof input.isActive === "boolean") record.isActive = input.isActive;
  }

  async deleteKey(keyId: string): Promise<void> {
    this.keys.delete(keyId);
  }

  async listKeys(): Promise<Array<{ id: string; key: string; name: string; isActive: boolean }>> {
    return [...this.keys.values()].map((k) => ({
      id: k.id,
      key: k.key,
      name: k.name,
      isActive: k.isActive,
    }));
  }

  async createProviderNode(input: CreateProviderNodeInput): Promise<ProviderNode> {
    return {
      id: `${input.type}-${randomUUID().slice(0, 8)}`,
      name: input.name,
      prefix: input.prefix,
      baseUrl: input.baseUrl,
      type: input.type,
    };
  }

  async createProviderConnection(input: CreateProviderConnectionInput): Promise<{ id: string; name: string }> {
    return { id: `conn-${randomUUID().slice(0, 8)}`, name: input.name };
  }

  async updateProviderConnectionKey(connectionId: string, _apiKey: string): Promise<boolean> {
    return connectionId.startsWith("conn-");
  }
}

function syntheticEmbedding(text: string): number[] {
  // Deterministic pseudo-embedding derived from the input for dev/test only.
  const dims = 8;
  const out = new Array<number>(dims).fill(0);
  for (let i = 0; i < text.length; i += 1) {
    out[i % dims] = (((out[i % dims] ?? 0) + text.charCodeAt(i)) % 1000) / 1000;
  }
  return out;
}
