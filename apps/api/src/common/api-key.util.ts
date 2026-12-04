import { createHash, randomBytes } from "node:crypto";

/**
 * Customer-facing API key format:
 *   pk_live_<64 hex>
 * The raw key is shown once; only its SHA-256 hash + display prefix/last4 are stored.
 */
export interface GeneratedApiKey {
  raw: string;
  prefix: string;
  last4: string;
  hash: string;
}

const KEY_BYTES = 0x20;

export function generateApiKey(env: "live" | "test" = "live"): GeneratedApiKey {
  const secret = randomBytes(KEY_BYTES).toString("hex");
  const raw = `pk_${env}_${secret}`;
  return {
    raw,
    prefix: raw.slice(0, 12),
    last4: raw.slice(-4),
    hash: hashApiKey(raw),
  };
}

export function hashApiKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function maskApiKey(raw: string): string {
  if (raw.length <= 12) return raw;
  return `${raw.slice(0, 8)}...${raw.slice(-4)}`;
}
