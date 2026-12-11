import { PrismaClient, TokenTier } from "@prisma/client";

const prisma = new PrismaClient();

// NOTE: model catalog is NOT seeded. The real models come from the upstream
// catalog via `POST /admin/models/sync` (WeizeRouter `/v1/models`). Seeding
// placeholder ids here previously left phantom models that the edge rejected.

/**
 * Retail token packages, direct-to-user.
 *
 * Cost basis: a Rp1.000.000 reseller plan yields 100B Regular + 100B Premium
 * (200B tokens), i.e. ~Rp5 per 1M tokens. Prices below keep a healthy margin
 * after payment fees, hosting, support and unsold quota.
 *
 * Every package is a single combined balance that works for ALL models; `tier`
 * is only the ledger label, so the catalog is not split per tier.
 */
const TOKEN_PACKAGES = [
  { id: "pkg_combined_10m", tokens: 10_000_000n, priceIdr: 2_000, label: "10M Token", sortOrder: 1 },
  { id: "pkg_combined_50m", tokens: 50_000_000n, priceIdr: 5_000, label: "50M Token", sortOrder: 2 },
  { id: "pkg_combined_100m", tokens: 100_000_000n, priceIdr: 10_000, label: "100M Token", sortOrder: 3 },
  { id: "pkg_combined_500m", tokens: 500_000_000n, priceIdr: 35_000, label: "500M Token", sortOrder: 4 },
  { id: "pkg_combined_1b", tokens: 1_000_000_000n, priceIdr: 59_000, label: "1B Token", sortOrder: 5 },
  { id: "pkg_combined_5b", tokens: 5_000_000_000n, priceIdr: 249_000, label: "5B Token", sortOrder: 6 },
  { id: "pkg_combined_10b", tokens: 10_000_000_000n, priceIdr: 449_000, label: "10B Token", sortOrder: 7 },
].map((pkg) => ({ ...pkg, tier: TokenTier.REGULAR, active: true }));

async function main(): Promise<void> {
  // Upsert by stable id: re-running must reconcile price/label/active instead of
  // skipping a stale legacy row that shares the same token amount.
  await prisma.tokenPackage.updateMany({
    where: { active: true, id: { notIn: TOKEN_PACKAGES.map((pkg) => pkg.id) } },
    data: { active: false },
  });
  for (const pkg of TOKEN_PACKAGES) {
    await prisma.tokenPackage.upsert({
      where: { id: pkg.id },
      create: pkg,
      update: {
        tokens: pkg.tokens,
        priceIdr: pkg.priceIdr,
        label: pkg.label,
        active: true,
        sortOrder: pkg.sortOrder,
      },
    });
  }

  console.log(
    `Seed complete. ${TOKEN_PACKAGES.length} combined-balance packages. ` +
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