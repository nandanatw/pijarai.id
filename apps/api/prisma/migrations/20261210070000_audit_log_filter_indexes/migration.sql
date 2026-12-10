-- The staff audit viewer filters by action and by a createdAt range, and orders
-- every page by createdAt. Without these indexes those filters scan the
-- append-only AuditLog table twice per page (rows + count).
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");