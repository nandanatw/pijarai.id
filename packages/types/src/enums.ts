/**
 * Canonical enums shared across apps and packages.
 * Values are string literals so they round-trip cleanly through JSON and
 * match the Prisma schema enum values exactly.
 */

export enum CustomerRole {
  ADMIN = "ADMIN",
  CUSTOMER = "CUSTOMER",
}

export enum CustomerStatus {
  ACTIVE = "ACTIVE",
  SUSPENDED = "SUSPENDED",
}

/** WeizeRouter token vaults. Standard models debit REGULAR, frontier models PREMIUM. */
export enum TokenTier {
  REGULAR = "REGULAR",
  PREMIUM = "PREMIUM",
}

export enum ApiKeyStatus {
  ACTIVE = "ACTIVE",
  REVOKED = "REVOKED",
  SUSPENDED = "SUSPENDED",
}

export enum LedgerEntryType {
  DEPOSIT = "DEPOSIT",
  USAGE_DEBIT = "USAGE_DEBIT",
  REFUND = "REFUND",
  ADJUSTMENT = "ADJUSTMENT",
  HOLD_RELEASE = "HOLD_RELEASE",
}

export enum LedgerActorType {
  ADMIN = "ADMIN",
  SYSTEM = "SYSTEM",
  CUSTOMER = "CUSTOMER",
}

export enum HoldStatus {
  ACTIVE = "ACTIVE",
  RELEASED = "RELEASED",
  SETTLED = "SETTLED",
  EXPIRED = "EXPIRED",
}

export enum UsageStatus {
  PENDING = "PENDING",
  SETTLED = "SETTLED",
  FAILED = "FAILED",
}

export enum DepositStatus {
  PENDING = "PENDING",
  PAID = "PAID",
  EXPIRED = "EXPIRED",
  FAILED = "FAILED",
}

export enum PaymentProviderKind {
  TRIPAY = "TRIPAY",
  DUITKU = "DUITKU",
  MIDTRANS = "MIDTRANS",
}

export enum ProviderConfigKind {
  WEIZEROUTER_MASTER = "WEIZEROUTER_MASTER",
  NINEROUTER_ADMIN = "NINEROUTER_ADMIN",
}

export enum SupportTicketStatus {
  OPEN = "OPEN",
  PENDING = "PENDING",
  RESOLVED = "RESOLVED",
  CLOSED = "CLOSED",
}

export enum SupportTicketPriority {
  LOW = "LOW",
  NORMAL = "NORMAL",
  HIGH = "HIGH",
  URGENT = "URGENT",
}

export enum ReconciliationStatus {
  RUNNING = "RUNNING",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
}

export enum WebhookProcessStatus {
  RECEIVED = "RECEIVED",
  PROCESSED = "PROCESSED",
  REJECTED = "REJECTED",
  FAILED = "FAILED",
}
