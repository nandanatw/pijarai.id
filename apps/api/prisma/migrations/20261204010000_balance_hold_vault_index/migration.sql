-- Hot path: the hold availability check and balance rollup filter holds by
-- vaultId + status.
CREATE INDEX "BalanceHold_vaultId_status_idx" ON "BalanceHold"("vaultId", "status");
