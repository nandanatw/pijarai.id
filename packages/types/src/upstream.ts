import { TokenTier } from "./enums";
import { UsageCounts } from "./billing";

/** A single chat message in an OpenAI-compatible request. */
export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool" | "developer";
  content: string | Array<Record<string, unknown>> | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: unknown[];
}

/** OpenAI-compatible chat completion request body (superset of common fields). */
export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  stream?: boolean;
  stream_options?: { include_usage?: boolean } | null;
  max_tokens?: number;
  max_completion_tokens?: number;
  temperature?: number;
  top_p?: number;
  n?: number;
  stop?: string | string[] | null;
  tools?: unknown[];
  tool_choice?: unknown;
  response_format?: unknown;
  [key: string]: unknown;
}

/** Normalized chunk yielded by the upstream streaming interface. */
export interface UpstreamChunk {
  /** Raw SSE line payload (already `data: ` stripped) or JSON object for non-stream. */
  data: string;
  /** Parsed usage, present on the terminal chunk when the upstream reports it. */
  usage?: UsageCounts | null;
  done: boolean;
}

export interface UpstreamModel {
  id: string;
  provider: string;
  displayName: string;
  tier: TokenTier;
  multiplier: number;
  contextWindow?: number | null;
  maxOutput?: number | null;
  enabled: boolean;
}

/** A resolved model entitlement used at authz time. */
export interface ResolvedModel {
  upstreamModelId: string;
  provider: string;
  displayName: string;
  tier: TokenTier;
  multiplier: number;
  enabled: boolean;
}

export interface StreamChatOptions {
  /** Mirror 9Router key that authorizes this customer's upstream call. */
  mirrorKey: string;
  request: ChatCompletionRequest;
  signal?: AbortSignal;
}

export interface RequestDetailFilter {
  provider?: string;
  model?: string;
  connectionId?: string;
  status?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export interface UpstreamRequestDetail {
  requestId: string;
  provider: string;
  model: string;
  status: string;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  latencyMs: number;
  createdAt: string;
}

export interface UpstreamUsageStats {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  cost: number;
}

/** One `byApiKey` aggregate from 9Router — keyed by `apiKey|model|provider`. */
export interface UpstreamUsageByApiKey extends UpstreamUsageStats {
  apiKey: string;
  apiKeyMasked: string;
  keyName: string;
  rawModel: string;
  provider: string;
  lastUsed?: string;
}

export interface UpstreamUsageSnapshot {
  totals: UpstreamUsageStats;
  byApiKey: UpstreamUsageByApiKey[];
  period: string;
  fetchedAt: string;
}

export interface CreateKeyInput {
  name: string;
}

export interface CreateProviderNodeInput {
  name: string;
  prefix: string;
  baseUrl: string;
  type: "openai-compatible" | "anthropic-compatible" | "custom-embedding";
  apiType?: "chat" | "responses";
}

export interface ProviderNode {
  id: string;
  name: string;
  prefix: string;
  baseUrl: string;
  type: string;
}

export interface CreateProviderConnectionInput {
  /** Provider node id (created via createProviderNode or a built-in provider id). */
  providerNodeId: string;
  name: string;
  apiKey: string;
  priority?: number;
}

export interface CreatedKey {
  id: string;
  key: string;
  name: string;
}

export interface KeyAccess {
  restricted: boolean;
  allow: string[];
}

export interface UpdateKeyAccessInput {
  keyId: string;
  access: KeyAccess;
  isActive?: boolean;
}

export interface UpstreamHealth {
  ok: boolean;
  detail?: string;
}
