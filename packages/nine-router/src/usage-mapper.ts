import type {
  UpstreamUsageByApiKey,
  UpstreamUsageSnapshot,
  UpstreamUsageStats,
} from "@pijarai/types";

/**
 * 9Router's `getUsageStats()` returns `byApiKey` keyed by the composite string
 * `"${apiKey}|${model}|${provider}"` — NOT per key alone. Each entry carries:
 *   { requests, promptTokens, completionTokens, cachedTokens, cost, rawModel,
 *     provider, apiKeyMasked, keyName, apiKeyKey, lastUsed }
 *
 * Never reconcile off the composite key directly: split on `|` and aggregate by
 * the apiKey segment.
 */

interface RawUsageEntry {
  requests?: number;
  promptTokens?: number;
  completionTokens?: number;
  cachedTokens?: number;
  cost?: number;
  rawModel?: string;
  provider?: string;
  apiKeyMasked?: string;
  keyName?: string;
  apiKeyKey?: string;
  apiKey?: string;
  lastUsed?: string;
}

export function parseCompositeKey(composite: string): {
  apiKey: string;
  model: string;
  provider: string;
} {
  const parts = composite.split("|");
  return {
    apiKey: parts[0] ?? "",
    model: parts[1] ?? "",
    provider: parts[2] ?? "",
  };
}

export function mapUsageEntry(composite: string, entry: RawUsageEntry): UpstreamUsageByApiKey {
  const parsed = parseCompositeKey(composite);
  const apiKey = entry.apiKeyKey ?? entry.apiKey ?? parsed.apiKey;
  return {
    apiKey,
    apiKeyMasked: entry.apiKeyMasked ?? maskKey(apiKey),
    keyName: entry.keyName ?? "",
    rawModel: entry.rawModel ?? parsed.model,
    provider: entry.provider ?? parsed.provider,
    requests: entry.requests ?? 0,
    promptTokens: entry.promptTokens ?? 0,
    completionTokens: entry.completionTokens ?? 0,
    cachedTokens: entry.cachedTokens ?? 0,
    cost: entry.cost ?? 0,
    lastUsed: entry.lastUsed,
  };
}

/**
 * Convert the raw 9Router `getUsageStats()` payload into a normalized snapshot.
 * Accepts the shape `{ totals?, byApiKey: Record<string, entry> | entry[] }`.
 */
export function mapUsageSnapshot(raw: unknown, period: string): UpstreamUsageSnapshot {
  const payload = (raw ?? {}) as Record<string, unknown>;
  const byApiKeyRaw = payload.byApiKey;
  const entries: UpstreamUsageByApiKey[] = [];

  if (Array.isArray(byApiKeyRaw)) {
    for (const item of byApiKeyRaw) {
      const record = item as Record<string, unknown>;
      const composite =
        typeof record.compositeKey === "string"
          ? record.compositeKey
          : `${record.apiKeyKey ?? ""}|${record.rawModel ?? ""}|${record.provider ?? ""}`;
      entries.push(mapUsageEntry(composite, record as RawUsageEntry));
    }
  } else if (byApiKeyRaw && typeof byApiKeyRaw === "object") {
    for (const [composite, value] of Object.entries(byApiKeyRaw as Record<string, RawUsageEntry>)) {
      entries.push(mapUsageEntry(composite, value));
    }
  }

  const totals: UpstreamUsageStats = {
    requests: toNumber(payload.requests) ?? sum(entries, (e) => e.requests),
    promptTokens: toNumber(payload.promptTokens) ?? sum(entries, (e) => e.promptTokens),
    completionTokens: toNumber(payload.completionTokens) ?? sum(entries, (e) => e.completionTokens),
    cachedTokens: toNumber(payload.cachedTokens) ?? sum(entries, (e) => e.cachedTokens),
    cost: toNumber(payload.cost) ?? sum(entries, (e) => e.cost),
  };

  return { totals, byApiKey: entries, period, fetchedAt: new Date().toISOString() };
}

/** Aggregate `byApiKey` entries by the raw apiKey segment (not the composite key). */
export function aggregateByApiKey(
  snapshot: UpstreamUsageSnapshot,
): Map<string, UpstreamUsageStats> {
  const result = new Map<string, UpstreamUsageStats>();
  for (const entry of snapshot.byApiKey) {
    const current = result.get(entry.apiKey) ?? {
      requests: 0,
      promptTokens: 0,
      completionTokens: 0,
      cachedTokens: 0,
      cost: 0,
    };
    current.requests += entry.requests;
    current.promptTokens += entry.promptTokens;
    current.completionTokens += entry.completionTokens;
    current.cachedTokens += entry.cachedTokens;
    current.cost += entry.cost;
    result.set(entry.apiKey, current);
  }
  return result;
}

function maskKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 8)}...${key.slice(-4)}`;
}

function sum<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((acc, item) => acc + pick(item), 0);
}

function toNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
