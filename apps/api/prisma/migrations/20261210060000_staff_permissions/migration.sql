-- Additive staff authorization. New and existing staff default to least
-- privilege: role='staff' with no permissions.
--
-- Deliberately NO blanket owner promotion. Promoting every pre-existing row
-- would silently escalate any leftover staff account to full owner (including
-- finance.mutate, providers.manage, backups.manage). Provision or upgrade the
-- intended bootstrap account explicitly after deploy:
--   node dist/staff-permissions.js <bootstrap-email> set <permissions...>
--   UPDATE "StaffAccount" SET "role" = 'owner' WHERE lower("email") = '<bootstrap-email>';
ALTER TABLE "StaffAccount" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'staff';
ALTER TABLE "StaffAccount" ADD COLUMN "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[];