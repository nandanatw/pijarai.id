import { PrismaClient } from '@prisma/client';
import { ALL_STAFF_PERMISSIONS, StaffPermission } from '@pijarai/types';

/**
 * Grant or revoke explicit staff permissions. Owners always pass the gate; this
 * is for non-owner staff. Usage:
 *   node dist/staff-permissions.js <email> grant finance.read finance.mutate
 *   node dist/staff-permissions.js <email> revoke providers.manage
 *   node dist/staff-permissions.js <email> set finance.read
 *   node dist/staff-permissions.js <email> list
 */
async function main() {
  const [emailArg, command, ...values] = process.argv.slice(2);
  const email = emailArg?.trim().toLowerCase();
  const valid = new Set<string>(ALL_STAFF_PERMISSIONS);
  if (!email || !command || !['grant', 'revoke', 'set', 'list'].includes(command)) {
    throw new Error('Usage: <email> grant|revoke|set <permission...> | <email> list');
  }
  if (command !== 'list' && values.length === 0) throw new Error('No permission given');
  const unknown = values.filter((value) => !valid.has(value));
  if (unknown.length > 0) {
    throw new Error(`Unknown permission: ${unknown.join(', ')}. Valid: ${ALL_STAFF_PERMISSIONS.join(', ')}`);
  }

  const db = new PrismaClient();
  try {
    const staff = await db.staffAccount.findUnique({ where: { email } });
    if (!staff) throw new Error('Staff account not found');
    const current = new Set(staff.permissions);
    if (command === 'grant') values.forEach((value) => current.add(value));
    if (command === 'revoke') values.forEach((value) => current.delete(value));
    if (command === 'set') {
      current.clear();
      values.forEach((value) => current.add(value));
    }
    const next = ALL_STAFF_PERMISSIONS.filter((permission: StaffPermission) => current.has(permission));
    if (command !== 'list') {
      await db.staffAccount.update({ where: { email }, data: { permissions: next } });
    }
    console.log(JSON.stringify({ email, role: staff.role, permissions: next }));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error(`Staff permission update failed: ${error.message}`);
  process.exitCode = 1;
});
