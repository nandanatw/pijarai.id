import type {
  ChatCompletionRequest,
  CreateProviderConnectionInput,
  CreateProviderNodeInput,
  CreatedKey,
  CreateKeyInput,
  ProviderNode,
  RequestDetailFilter,
  UpstreamChunk,
  UpstreamHealth,
  UpstreamModel,
  UpstreamRequestDetail,
  UpstreamUsageSnapshot,
  UpdateKeyAccessInput,
} from "@pijarai/types";

/**
 * The single port every upstream implementation must satisfy.
 *
 * Two implementations exist:
 *  - `MockUpstream`       — synthetic streaming + usage for dev/test (no master key).
 *  - `NineRouterClient`   — real HTTP client against a 9Router instance.
 *
 * Billing and the gateway depend ONLY on this interface, so swapping
 * `UPSTREAM_DRIVER` from `mock` to `ninrouter` changes no billing logic.
 */
export interface UpstreamProvider {
  /** Stream a chat completion. Yields normalized chunks; terminal chunk carries usage when reported. */
  streamChat(options: {
    mirrorKey: string;
    request: ChatCompletionRequest;
    signal?: AbortSignal;
  }): AsyncIterable<UpstreamChunk>;

  /** Non-streaming chat completion. */
  chat(options: {
    mirrorKey: string;
    request: ChatCompletionRequest;
    signal?: AbortSignal;
  }): Promise<{ body: unknown; usage: import("@pijarai/types").UsageCounts | null }>;

  /**
   * Generic JSON passthrough for the other OpenAI/Anthropic-compatible
   * endpoints (`/v1/embeddings`, `/v1/responses`, Anthropic `/v1/messages`).
   * Usage is extracted when the upstream reports it.
   */
  proxyJson(options: {
    path: string;
    mirrorKey: string;
    body: unknown;
    signal?: AbortSignal;
  }): Promise<{ body: unknown; usage: import("@pijarai/types").UsageCounts | null }>;

  /** Generic SSE passthrough for streaming variants of the above. */
  proxyStream(options: {
    path: string;
    mirrorKey: string;
    body: unknown;
    signal?: AbortSignal;
  }): AsyncIterable<UpstreamChunk>;

  /** Model catalog as seen by the upstream. */
  listModels(): Promise<UpstreamModel[]>;

  /** Aggregate usage over a period (9Router `period` semantics). */
  getUsageStats(period: string): Promise<UpstreamUsageSnapshot>;

  /** Per-request detail rows. */
  getRequestDetails(filter: RequestDetailFilter): Promise<UpstreamRequestDetail[]>;

  health(): Promise<UpstreamHealth>;

  // ── Admin operations (mirror-key lifecycle) ────────────────
  createKey(input: CreateKeyInput): Promise<CreatedKey>;
  updateKeyAccess(input: UpdateKeyAccessInput): Promise<void>;
  deleteKey(keyId: string): Promise<void>;
  listKeys(): Promise<Array<{ id: string; key: string; name: string; isActive: boolean }>>;

  // ── Admin operations (upstream provider registration) ──────
  /** Create a provider node (e.g. openai-compatible) that points at an upstream base URL. */
  createProviderNode(input: CreateProviderNodeInput): Promise<ProviderNode>;
  /** Register a master-key connection under an existing provider node. */
  createProviderConnection(input: CreateProviderConnectionInput): Promise<{ id: string; name: string }>;
  /**
   * Replace the API key on an existing provider connection (key rotation without
   * recreating the node/connection that models point at). Returns false when the
   * connection no longer exists.
   */
  updateProviderConnectionKey(connectionId: string, apiKey: string): Promise<boolean>;
}
