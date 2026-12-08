-- Manually-tracked upstream (WeizeRouter) quota per vault. WeizeRouter has no
-- public balance API, so an admin records the balance; PijarAI tracks usage and
-- flips `exhausted` automatically on an upstream HTTP 402.
CREATE TABLE "UpstreamBalance" (
    "id" TEXT NOT NULL,
    "tier" "TokenTier" NOT NULL,
    "balanceTokens" BIGINT NOT NULL DEFAULT 0,
    "thresholdTokens" BIGINT NOT NULL DEFAULT 0,
    "exhausted" BOOLEAN NOT NULL DEFAULT false,
    "exhaustedAt" TIMESTAMP(3),
    "note" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UpstreamBalance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UpstreamBalance_tier_key" ON "UpstreamBalance"("tier");

INSERT INTO "UpstreamBalance" ("id", "tier", "balanceTokens", "thresholdTokens", "updatedAt")
VALUES
  ('upstreambalance_regular', 'REGULAR', 0, 0, CURRENT_TIMESTAMP),
  ('upstreambalance_premium', 'PREMIUM', 0, 0, CURRENT_TIMESTAMP)
ON CONFLICT ("tier") DO NOTHING;
