CREATE TABLE "StaffAccount" (
  "id" TEXT PRIMARY KEY, "email" TEXT NOT NULL, "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL, "enabled" BOOLEAN NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX "StaffAccount_email_key" ON "StaffAccount"("email");
CREATE TABLE "StaffSession" (
  "tokenHash" TEXT PRIMARY KEY, "staffId" TEXT NOT NULL REFERENCES "StaffAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3)
);
CREATE INDEX "StaffSession_staffId_idx" ON "StaffSession"("staffId");
