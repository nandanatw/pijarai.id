import { PrismaClient, TokenTier } from "@prisma/client";

const prisma = new PrismaClient();

// NOTE: model catalog is NOT seeded. The real models come from the upstream
// catalog via `POST /admin/models/sync` (WeizeRouter `/v1/models`). Seeding
// placeholder ids here previously left phantom models that the edge rejected.

const TOKEN_PACKAGES = [
  { tier: TokenTier.REGULAR, tokens: 5_000_000n, priceIdr: 150_000, label: "5J Token Reguler", sortOrder: 1 },
  { tier: TokenTier.REGULAR, tokens: 25_000_000n, priceIdr: 700_000, label: "25J Token Reguler", sortOrder: 2 },
  { tier: TokenTier.REGULAR, tokens: 100_000_000n, priceIdr: 2_500_000, label: "100J Token Reguler", sortOrder: 3 },
  { tier: TokenTier.PREMIUM, tokens: 5_000_000n, priceIdr: 175_000, label: "5J Token Premium", sortOrder: 4 },
  { tier: TokenTier.PREMIUM, tokens: 25_000_000n, priceIdr: 800_000, label: "25J Token Premium", sortOrder: 5 },
  { tier: TokenTier.PREMIUM, tokens: 100_000_000n, priceIdr: 2_900_000, label: "100J Token Premium", sortOrder: 6 },
];

async function main(): Promise<void> {
  for (const pkg of TOKEN_PACKAGES) {
    const existing = await prisma.tokenPackage.findFirst({
      where: { tier: pkg.tier, tokens: pkg.tokens },
    });
    if (!existing) {
      await prisma.tokenPackage.create({ data: pkg });
    }
  }

  console.log(
    `Seed complete. ${TOKEN_PACKAGES.length} packages. ` +
      "Run POST /admin/models/sync to load the real model catalog.",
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
