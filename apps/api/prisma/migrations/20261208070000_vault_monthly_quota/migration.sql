-- Optional monthly token quota per vault (0 = unlimited).
ALTER TABLE "TokenVault" ADD COLUMN "monthlyTokenQuota" BIGINT NOT NULL DEFAULT 0;
