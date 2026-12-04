import { PrismaClient, CustomerRole, CustomerStatus, TokenTier } from "@prisma/client";
import { randomBytes, scrypt as scryptCb } from "node:crypto";
import { promisify } from "node:util";

const prisma = new PrismaClient();
const scrypt = promisify(scryptCb);

// NOTE: the runtime auth service uses Argon2id. The seed intentionally keeps a
// dependency-free scrypt hash so `prisma db seed` runs without native build
// steps; the admin password is reset to Argon2id on first login if desired.
async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

const MOCK_MODELS = [
  { id: "mimo-7b", provider: "weizerouter-regular", name: "MiMo 7B", tier: TokenTier.REGULAR, mult: 1, ctx: 32768, max: 4096 },
  { id: "qwen2.5-72b", provider: "weizerouter-regular", name: "Qwen2.5 72B", tier: TokenTier.REGULAR, mult: 1.5, ctx: 131072, max: 8192 },
  { id: "deepseek-v3", provider: "weizerouter-regular", name: "DeepSeek V3", tier: TokenTier.REGULAR, mult: 2, ctx: 65536, max: 8192 },
  { id: "claude-sonnet-4.5", provider: "weizerouter-premium", name: "Claude Sonnet 4.5", tier: TokenTier.PREMIUM, mult: 5, ctx: 200000, max: 8192 },
  { id: "gpt-6", provider: "weizerouter-premium", name: "GPT-6", tier: TokenTier.PREMIUM, mult: 6, ctx: 128000, max: 16384 },
  { id: "gemini-3-high", provider: "weizerouter-premium", name: "Gemini 3 High", tier: TokenTier.PREMIUM, mult: 4, ctx: 1000000, max: 16384 },
];

const TOKEN_PACKAGES = [
  { tier: TokenTier.REGULAR, tokens: 5_000_000n, priceIdr: 150_000, label: "5J Token Reguler", sortOrder: 1 },
  { tier: TokenTier.REGULAR, tokens: 25_000_000n, priceIdr: 700_000, label: "25J Token Reguler", sortOrder: 2 },
  { tier: TokenTier.REGULAR, tokens: 100_000_000n, priceIdr: 2_500_000, label: "100J Token Reguler", sortOrder: 3 },
  { tier: TokenTier.PREMIUM, tokens: 5_000_000n, priceIdr: 175_000, label: "5J Token Premium", sortOrder: 4 },
  { tier: TokenTier.PREMIUM, tokens: 25_000_000n, priceIdr: 800_000, label: "25J Token Premium", sortOrder: 5 },
  { tier: TokenTier.PREMIUM, tokens: 100_000_000n, priceIdr: 2_900_000, label: "100J Token Premium", sortOrder: 6 },
];

async function main(): Promise<void> {
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@pijarai.id";
  // Never provision a live admin with a well-known default password.
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 12) {
    throw new Error(
      "SEED_ADMIN_PASSWORD is required and must be at least 12 characters. " +
        "Set it in the environment before running the seed.",
    );
  }

  const admin = await prisma.customer.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: "PijarAI Admin",
      role: CustomerRole.ADMIN,
      status: CustomerStatus.ACTIVE,
      emailVerified: true,
      passwordHash: await hashPassword(adminPassword),
    },
  });

  for (const tier of [TokenTier.REGULAR, TokenTier.PREMIUM]) {
    await prisma.tokenVault.upsert({
      where: { customerId_tier: { customerId: admin.id, tier } },
      update: {},
      create: { customerId: admin.id, tier, balanceTokens: 0n },
    });
  }

  for (const model of MOCK_MODELS) {
    await prisma.model.upsert({
      where: { upstreamModelId: model.id },
      update: {
        provider: model.provider,
        displayName: model.name,
        tier: model.tier,
        multiplier: model.mult,
        contextWindow: model.ctx,
        maxOutput: model.max,
        enabled: true,
      },
      create: {
        upstreamModelId: model.id,
        provider: model.provider,
        displayName: model.name,
        tier: model.tier,
        multiplier: model.mult,
        contextWindow: model.ctx,
        maxOutput: model.max,
        enabled: true,
      },
    });
  }

  for (const pkg of TOKEN_PACKAGES) {
    const existing = await prisma.tokenPackage.findFirst({
      where: { tier: pkg.tier, tokens: pkg.tokens },
    });
    if (!existing) {
      await prisma.tokenPackage.create({ data: pkg });
    }
  }

  console.log(
    `Seed complete. Admin: ${adminEmail}. ${MOCK_MODELS.length} models, ${TOKEN_PACKAGES.length} packages.`,
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
