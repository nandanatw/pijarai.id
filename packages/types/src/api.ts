import { CustomerRole, CustomerStatus, TokenTier } from "./enums";
import { UsageCounts, VaultBalance } from "./billing";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: CustomerRole;
  status: CustomerStatus;
  /** Staff only: "owner" bypasses the permission check, "staff" is checked. */
  staffRole?: "owner" | "staff";
  /** Staff only: granted permission keys. */
  permissions?: string[];
}

export interface CustomerSummary {
  id: string;
  email: string;
  name: string;
  role: CustomerRole;
  status: CustomerStatus;
  createdAt: string;
  balances: VaultBalance[];
}

export interface ApiKeyView {
  id: string;
  prefix: string;
  last4: string;
  name: string;
  status: string;
  createdAt: string;
  revokedAt?: string | null;
}

export interface UsageRecordView {
  id: string;
  model: string;
  tier: TokenTier;
  usage: UsageCounts;
  multiplier: number;
  billedTokens: number;
  status: string;
  estimated: boolean;
  streamed: boolean;
  latencyMs: number;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Standard OpenAI-compatible error envelope. */
export interface ApiErrorBody {
  error: {
    message: string;
    type: string;
    code?: string | null;
    param?: string | null;
  };
}
