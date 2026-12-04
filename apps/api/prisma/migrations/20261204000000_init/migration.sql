-- CreateEnum
CREATE TYPE "CustomerRole" AS ENUM ('ADMIN', 'CUSTOMER');
CREATE TYPE "CustomerStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE "TokenTier" AS ENUM ('REGULAR', 'PREMIUM');
CREATE TYPE "ApiKeyStatus" AS ENUM ('ACTIVE', 'REVOKED', 'SUSPENDED');
CREATE TYPE "LedgerEntryType" AS ENUM ('DEPOSIT', 'USAGE_DEBIT', 'REFUND', 'ADJUSTMENT', 'HOLD_RELEASE');
CREATE TYPE "LedgerActorType" AS ENUM ('ADMIN', 'SYSTEM', 'CUSTOMER');
CREATE TYPE "HoldStatus" AS ENUM ('ACTIVE', 'RELEASED', 'SETTLED', 'EXPIRED');
CREATE TYPE "UsageStatus" AS ENUM ('PENDING', 'SETTLED', 'FAILED');
CREATE TYPE "DepositStatus" AS ENUM ('PENDING', 'PAID', 'EXPIRED', 'FAILED');
CREATE TYPE "PaymentProviderKind" AS ENUM ('TRIPAY', 'DUITKU', 'MIDTRANS');
CREATE TYPE "ProviderConfigKind" AS ENUM ('WEIZEROUTER_MASTER', 'NINEROUTER_ADMIN');
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'PENDING', 'RESOLVED', 'CLOSED');
CREATE TYPE "SupportTicketPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');
CREATE TYPE "ReconciliationStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');
CREATE TYPE "WebhookProcessStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'REJECTED', 'FAILED');

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "CustomerRole" NOT NULL DEFAULT 'CUSTOMER',
    "status" "CustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TokenVault" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "balanceTokens" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TokenVault_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TokenLedger" (
    "id" TEXT NOT NULL,
    "vaultId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "type" "LedgerEntryType" NOT NULL,
    "tokens" BIGINT NOT NULL,
    "balanceAfter" BIGINT NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "idempotencyKey" TEXT,
    "actorType" "LedgerActorType" NOT NULL,
    "adminId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TokenLedger_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TokenPackage" (
    "id" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "tokens" BIGINT NOT NULL,
    "priceIdr" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TokenPackage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BalanceHold" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "vaultId" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "requestId" TEXT NOT NULL,
    "tokens" BIGINT NOT NULL,
    "status" "HoldStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "settledAt" TIMESTAMP(3),
    CONSTRAINT "BalanceHold_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ApiKeyStatus" NOT NULL DEFAULT 'ACTIVE',
    "rotatedFromId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NineRouterKey" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "nrKeyId" TEXT NOT NULL,
    "nrKeyCiphertext" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NineRouterKey_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Model" (
    "id" TEXT NOT NULL,
    "upstreamModelId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "multiplier" DECIMAL(12,4) NOT NULL DEFAULT 1,
    "contextWindow" INTEGER,
    "maxOutput" INTEGER,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Model_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UsageRecord" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "apiKeyId" TEXT,
    "model" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "vaultId" TEXT,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "cachedTokens" INTEGER NOT NULL DEFAULT 0,
    "multiplier" DECIMAL(12,4) NOT NULL DEFAULT 1,
    "billedTokens" BIGINT NOT NULL DEFAULT 0,
    "requestId" TEXT NOT NULL,
    "status" "UsageStatus" NOT NULL DEFAULT 'PENDING',
    "estimated" BOOLEAN NOT NULL DEFAULT false,
    "streamed" BOOLEAN NOT NULL DEFAULT false,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "settled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UsageRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Deposit" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "packageId" TEXT,
    "tier" "TokenTier" NOT NULL,
    "provider" "PaymentProviderKind" NOT NULL,
    "providerRef" TEXT,
    "priceIdr" INTEGER NOT NULL,
    "tokens" BIGINT NOT NULL,
    "status" "DepositStatus" NOT NULL DEFAULT 'PENDING',
    "qrString" TEXT,
    "expiresAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Deposit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentWebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" "PaymentProviderKind" NOT NULL,
    "eventId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "signatureValid" BOOLEAN NOT NULL DEFAULT false,
    "status" "WebhookProcessStatus" NOT NULL DEFAULT 'RECEIVED',
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorType" "LedgerActorType" NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
    "assignedAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TicketMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TicketMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReconciliationRun" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "status" "ReconciliationStatus" NOT NULL DEFAULT 'RUNNING',
    CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReconciliationDiff" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "pijaraiTokens" BIGINT NOT NULL,
    "upstreamTokens" BIGINT NOT NULL,
    "delta" BIGINT NOT NULL,
    "note" TEXT,
    CONSTRAINT "ReconciliationDiff_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProviderConfig" (
    "id" TEXT NOT NULL,
    "kind" "ProviderConfigKind" NOT NULL,
    "tier" "TokenTier",
    "valueCiphertext" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'unconfigured',
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProviderConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_email_key" ON "Customer"("email");
CREATE INDEX "Customer_status_idx" ON "Customer"("status");
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");
CREATE INDEX "RefreshToken_customerId_idx" ON "RefreshToken"("customerId");
CREATE UNIQUE INDEX "TokenVault_customerId_tier_key" ON "TokenVault"("customerId", "tier");
CREATE UNIQUE INDEX "TokenLedger_idempotencyKey_key" ON "TokenLedger"("idempotencyKey");
CREATE INDEX "TokenLedger_customerId_tier_createdAt_idx" ON "TokenLedger"("customerId", "tier", "createdAt");
CREATE INDEX "TokenLedger_vaultId_createdAt_idx" ON "TokenLedger"("vaultId", "createdAt");
CREATE INDEX "TokenPackage_active_tier_sortOrder_idx" ON "TokenPackage"("active", "tier", "sortOrder");
CREATE UNIQUE INDEX "BalanceHold_requestId_key" ON "BalanceHold"("requestId");
CREATE INDEX "BalanceHold_customerId_status_idx" ON "BalanceHold"("customerId", "status");
CREATE INDEX "BalanceHold_status_expiresAt_idx" ON "BalanceHold"("status", "expiresAt");
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
CREATE INDEX "ApiKey_customerId_status_idx" ON "ApiKey"("customerId", "status");
CREATE INDEX "ApiKey_prefix_idx" ON "ApiKey"("prefix");
CREATE UNIQUE INDEX "NineRouterKey_customerId_key" ON "NineRouterKey"("customerId");
CREATE UNIQUE INDEX "Model_upstreamModelId_key" ON "Model"("upstreamModelId");
CREATE INDEX "Model_enabled_tier_idx" ON "Model"("enabled", "tier");
CREATE UNIQUE INDEX "UsageRecord_requestId_key" ON "UsageRecord"("requestId");
CREATE INDEX "UsageRecord_customerId_createdAt_idx" ON "UsageRecord"("customerId", "createdAt");
CREATE INDEX "UsageRecord_model_createdAt_idx" ON "UsageRecord"("model", "createdAt");
CREATE INDEX "UsageRecord_status_idx" ON "UsageRecord"("status");
CREATE UNIQUE INDEX "Deposit_idempotencyKey_key" ON "Deposit"("idempotencyKey");
CREATE INDEX "Deposit_customerId_status_idx" ON "Deposit"("customerId", "status");
CREATE INDEX "Deposit_providerRef_idx" ON "Deposit"("providerRef");
CREATE UNIQUE INDEX "PaymentWebhookEvent_eventId_key" ON "PaymentWebhookEvent"("eventId");
CREATE INDEX "PaymentWebhookEvent_provider_status_idx" ON "PaymentWebhookEvent"("provider", "status");
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");
CREATE INDEX "SupportTicket_status_priority_idx" ON "SupportTicket"("status", "priority");
CREATE INDEX "TicketMessage_ticketId_createdAt_idx" ON "TicketMessage"("ticketId", "createdAt");
CREATE INDEX "ReconciliationDiff_runId_idx" ON "ReconciliationDiff"("runId");
CREATE INDEX "ReconciliationDiff_customerId_tier_idx" ON "ReconciliationDiff"("customerId", "tier");
CREATE UNIQUE INDEX "ProviderConfig_kind_tier_key" ON "ProviderConfig"("kind", "tier");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TokenVault" ADD CONSTRAINT "TokenVault_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TokenLedger" ADD CONSTRAINT "TokenLedger_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "TokenVault"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TokenLedger" ADD CONSTRAINT "TokenLedger_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BalanceHold" ADD CONSTRAINT "BalanceHold_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BalanceHold" ADD CONSTRAINT "BalanceHold_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "TokenVault"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NineRouterKey" ADD CONSTRAINT "NineRouterKey_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_apiKeyId_fkey" FOREIGN KEY ("apiKeyId") REFERENCES "ApiKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "TokenVault"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "TokenPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TicketMessage" ADD CONSTRAINT "TicketMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReconciliationDiff" ADD CONSTRAINT "ReconciliationDiff_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
