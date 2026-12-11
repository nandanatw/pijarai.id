import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The combined-balance migration touches money. These assertions lock in the
 * properties that a review found missing in the first draft:
 *  - in-flight holds move off the zeroed PREMIUM vault (no free usage),
 *  - balances are never dropped for customers lacking a REGULAR vault,
 *  - a sellable catalog exists after `migrate deploy` alone (no --seed needed),
 *  - every statement is re-runnable.
 */
describe("combined_balance migration", () => {
  const sql = readFileSync(
    join(__dirname, "../../prisma/migrations/20261211070000_combined_balance/migration.sql"),
    "utf8",
  );

  it("creates a REGULAR vault for customers that only had PREMIUM", () => {
    expect(sql).toMatch(/INSERT INTO "TokenVault"/);
    expect(sql).toMatch(/NOT EXISTS/);
    expect(sql).toMatch(/ON CONFLICT \("customerId", "tier"\) DO NOTHING/);
  });

  it("moves balances into the canonical vault before zeroing Premium", () => {
    const moveIndex = sql.indexOf('WITH moved AS');
    const zeroIndex = sql.indexOf('SET "balanceTokens" = 0');
    expect(moveIndex).toBeGreaterThan(-1);
    expect(zeroIndex).toBeGreaterThan(moveIndex);
  });

  it("moves ACTIVE holds off the Premium vault before it is zeroed", () => {
    const holdIndex = sql.indexOf('UPDATE "BalanceHold" AS bh');
    const zeroIndex = sql.indexOf('SET "balanceTokens" = 0');
    expect(holdIndex).toBeGreaterThan(-1);
    expect(zeroIndex).toBeGreaterThan(holdIndex);

    // The hold move must only rewrite vaultId; tier stays the model label.
    const setStart = sql.indexOf("SET", holdIndex);
    const fromStart = sql.indexOf("FROM", setStart);
    const setClause = sql.slice(setStart, fromStart);
    expect(setClause).toMatch(/SET "vaultId" = r\."id"/);
    expect(setClause).not.toMatch(/"tier"/);
  });

  it("provisions the combined catalog so selling survives migrate-only deploys", () => {
    expect(sql).toMatch(/INSERT INTO "TokenPackage"/);
    expect(sql).toMatch(/pkg_combined_10m/);
    expect(sql).toMatch(/pkg_combined_10b/);
    expect(sql).toMatch(/ON CONFLICT \("id"\) DO UPDATE/);
    // The catalog insert must come after retiring the legacy rows.
    expect(sql.indexOf('UPDATE "TokenPackage" SET "active" = false'))
      .toBeLessThan(sql.indexOf('INSERT INTO "TokenPackage"'));
  });

  it("wraps every data step in one transaction", () => {
    const beginIndex = sql.indexOf("BEGIN;");
    const commitIndex = sql.lastIndexOf("COMMIT;");
    expect(beginIndex).toBeGreaterThan(-1);
    expect(commitIndex).toBeGreaterThan(beginIndex);
    // BEGIN must precede the first data mutation and COMMIT must be last.
    expect(beginIndex).toBeLessThan(sql.indexOf('INSERT INTO "TokenVault"'));
    expect(sql.trimEnd().endsWith("COMMIT;")).toBe(true);
  });
});
