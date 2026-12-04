import { TokenTier } from "@pijarai/types";
import { BillingService } from "./billing.service";

/**
 * Pure-function tests for the token debit formula. These do not touch the DB,
 * so they run without PostgreSQL.
 *
 *   billed = ceil((prompt + completion) × multiplier)
 */
describe("BillingService.computeBilling", () => {
  const service = new BillingService({} as never);

  it("applies the multiplier and rounds up", () => {
    const result = service.computeBilling({
      tier: TokenTier.REGULAR,
      multiplier: 1.5,
      promptTokens: 100,
      completionTokens: 51,
      cachedTokens: 10,
      estimated: false,
    });
    // ceil(151 * 1.5) = ceil(226.5) = 227
    expect(result.billedTokens).toBe(227);
    expect(result.cachedTokens).toBe(10);
  });

  it("charges zero for an empty response", () => {
    const result = service.computeBilling({
      tier: TokenTier.PREMIUM,
      multiplier: 5,
      promptTokens: 0,
      completionTokens: 0,
      cachedTokens: 0,
      estimated: false,
    });
    expect(result.billedTokens).toBe(0);
  });

  it("preserves the estimated flag for reconciliation", () => {
    const result = service.computeBilling({
      tier: TokenTier.REGULAR,
      multiplier: 1,
      promptTokens: 2000,
      completionTokens: 0,
      cachedTokens: 0,
      estimated: true,
    });
    expect(result.estimated).toBe(true);
    expect(result.billedTokens).toBe(2000);
  });
});
