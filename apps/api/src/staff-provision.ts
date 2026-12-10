import { PrismaClient } from '@prisma/client';
import { ALL_STAFF_PERMISSIONS } from '@pijarai/types';
import * as argon2 from 'argon2';

/**
 * Provision the bootstrap staff owner. The first account is the only one that
 * gets every permission; later staff must be created least-privilege and have
 * permissions granted explicitly.
 */
async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const wantsOwner = process.argv[3] === '--owner';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || process.stdin.isTTY) throw new Error('Usage: pipe a new staff password on stdin; pass email and optional --owner as arguments');
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 514) throw new Error('Password too long');
  }
  const password = input.replace(/\r?\n$/, '');
  if (password.length < 16 || password.length > 512) throw new Error('Use 16-512 characters');
  const db = new PrismaClient();
  try {
    await db.staffAccount.create({data:{
      email,
      name:email,
      passwordHash:await argon2.hash(password,{type:argon2.argon2id}),
      role:wantsOwner ? 'owner' : 'staff',
      permissions:wantsOwner ? ALL_STAFF_PERMISSIONS : [],
    }});
  } finally { await db.$disconnect(); }
}

main().catch(() => {console.error('Staff creation failed. Check email, fresh password on stdin, database availability, and duplicate account.'); process.exitCode=1;});
