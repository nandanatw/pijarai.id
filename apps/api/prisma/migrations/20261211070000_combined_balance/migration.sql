-- Combined user balance.
--
-- Customers now spend ONE token pool for both Regular and Premium models. The
-- REGULAR vault becomes the canonical spendable vault; the PREMIUM vault is
-- retained as a zero-balance historical row so existing ledger/hold foreign
-- keys and audit history stay intact.
--
-- The tier column on Model/UsageRecord/TokenLedger/BalanceHold is NOT removed:
-- it still records which model class consumed tokens for routing and upstream
-- reconciliation.
--
-- Idempotent and additive: safe to re-run on a partially migrated database.

BEGIN;

-- 1) Guarantee every customer that owns any vault has a REGULAR vault. This
--    covers legacy accounts that somehow only have a PREMIUM row, so no balance
--    can be orphaned.
INSERT INTO "TokenVault" ("id", "customerId", "tier", "balanceTokens", "monthlyTokenQuota", "updatedAt", "createdAt")
SELECT
  'vault_reg_' || p."customerId",
  p."customerId",
  'REGULAR',
  0,
  0,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "TokenVault" p
WHERE p."tier" = 'PREMIUM'
  AND NOT EXISTS (
    SELECT 1 FROM "TokenVault" r
    WHERE r."customerId" = p."customerId" AND r."tier" = 'REGULAR'
  )
ON CONFLICT ("customerId", "tier") DO NOTHING;

-- 2) Move every PREMIUM balance into the customer's canonical REGULAR vault.
--    Existing REGULAR balance is preserved and incremented.
WITH moved AS (
  SELECT
    p."customerId"    AS customer_id,
    r."id"            AS regular_id,
    p."balanceTokens" AS amount
  FROM "TokenVault" p
  JOIN "TokenVault" r
    ON r."customerId" = p."customerId" AND r."tier" = 'REGULAR'
  WHERE p."tier" = 'PREMIUM'
    AND p."balanceTokens" > 0
    AND p."id" <> r."id"
)
UPDATE "TokenVault" r
SET "balanceTokens" = r."balanceTokens" + m.amount,
    "updatedAt" = CURRENT_TIMESTAMP
FROM moved m
WHERE r."id" = m.regular_id;

-- 3) Move ACTIVE holds off the legacy PREMIUM vaults onto the canonical vault
--    BEFORE zeroing. A hold created before the deploy is settled after it, and
--    settle() debits `hold.vaultId`; if that vault is zeroed the request would
--    settle for 0 tokens (free usage) and the reservation would be invisible to
--    the combined balance. The hold keeps its model tier for reporting.
UPDATE "BalanceHold" AS bh
SET "vaultId" = r."id"
FROM "TokenVault" p
JOIN "TokenVault" r
  ON r."customerId" = p."customerId" AND r."tier" = 'REGULAR'
WHERE bh."vaultId" = p."id"
  AND p."tier" = 'PREMIUM'
  AND p."id" <> r."id";

-- 4) Zero the legacy PREMIUM vaults now that their balance and holds moved.
UPDATE "TokenVault" p
SET "balanceTokens" = 0,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE p."tier" = 'PREMIUM'
  AND p."balanceTokens" > 0
  AND EXISTS (
    SELECT 1 FROM "TokenVault" r
    WHERE r."customerId" = p."customerId" AND r."tier" = 'REGULAR'
  );

-- 5) Replace the per-tier retail catalog with combined-balance packages.
--    Selling must not depend on an opt-in `--seed` after a normal deploy, so the
--    catalog is provisioned here. Old rows are kept for deposit history.
UPDATE "TokenPackage" SET "active" = false WHERE "active" = true;

INSERT INTO "TokenPackage" ("id", "tier", "tokens", "priceIdr", "label", "active", "sortOrder", "createdAt")
VALUES
  ('pkg_combined_10m',  'REGULAR', 10000000::bigint,    2000,   '10M Token',  true, 1, CURRENT_TIMESTAMP),
  ('pkg_combined_50m',  'REGULAR', 50000000::bigint,    5000,   '50M Token',  true, 2, CURRENT_TIMESTAMP),
  ('pkg_combined_100m', 'REGULAR', 100000000::bigint,   10000,  '100M Token', true, 3, CURRENT_TIMESTAMP),
  ('pkg_combined_500m', 'REGULAR', 500000000::bigint,   35000,  '500M Token', true, 4, CURRENT_TIMESTAMP),
  ('pkg_combined_1b',   'REGULAR', 1000000000::bigint,  59000,  '1B Token',   true, 5, CURRENT_TIMESTAMP),
  ('pkg_combined_5b',   'REGULAR', 5000000000::bigint,  249000, '5B Token',   true, 6, CURRENT_TIMESTAMP),
  ('pkg_combined_10b',  'REGULAR', 10000000000::bigint, 449000, '10B Token',  true, 7, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO UPDATE
SET "tokens" = EXCLUDED."tokens",
    "priceIdr" = EXCLUDED."priceIdr",
    "label" = EXCLUDED."label",
    "active" = true,
    "sortOrder" = EXCLUDED."sortOrder";

COMMIT;