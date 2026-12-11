import { LedgerEntryType, LedgerActorType, TokenTier } from "./enums";

/** OpenAI-style usage block as reported (or estimated) by the upstream. */
export interface UsageCounts {
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  totalTokens: number;
  /** True when counts were estimated upstream, not measured. */
  estimated?: boolean;
}

/**
 * Result of the settle-time token computation.
 *
 * `billedTokens` is what is debited from the vault:
 *   ceil((promptTokens + completionTokens) × multiplier)
 *
 * `estimated` is true whenever the upstream did not report real usage and the
 * PijarAI fallback estimator fired. Reconciliation must treat estimated rows
 * specially.
 */
export interface BillingComputation {
  tier: TokenTier;
  multiplier: number;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  billedTokens: number;
  estimated: boolean;
}

export interface HoldRequest {
  customerId: string;
  vaultId: string;
  tier: TokenTier;
  requestId: string;
  tokens: number;
}

export interface LedgerEntry {
  vaultId: string;
  customerId: string;
  tier: TokenTier;
  type: LedgerEntryType;
  tokens: number;
  balanceAfter: number;
  refType?: string | null;
  refId?: string | null;
  idempotencyKey?: string | null;
  actorType: LedgerActorType;
  adminId?: string | null;
  reason?: string | null;
}

/**
 * A customer spends from ONE combined pool regardless of model tier. `tier` is
 * kept for backward compatibility and is always the canonical vault tier; the
 * `kind` field tells the UI to render a single "saldo token" card.
 */
export interface VaultBalance {
  tier: TokenTier;
  kind: "COMBINED";
  balanceTokens: number;
  activeHolds: number;
  availableTokens: number;
  /** Soft monthly cap in tokens; 0 = unlimited. */
  monthlyQuota: number;
  /** Billed tokens used in the current calendar month. */
  monthUsed: number;
}

/**
 * Canonical PijarAI usage convention (mirrors 9Router):
 * `promptTokens` is the TOTAL input INCLUDING cache read + cache creation;
 * `cachedTokens` is a SUBSET of `promptTokens`.
 */
export interface TokenPackageSpec {
  tier: TokenTier;
  tokens: number;
  priceIdr: number;
  label: string;
}
