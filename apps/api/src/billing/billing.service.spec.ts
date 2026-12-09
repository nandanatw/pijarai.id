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

  const validInput = {
    tier: TokenTier.REGULAR,
    multiplier: 1.5,
    promptTokens: 100,
    completionTokens: 51,
    cachedTokens: 10,
    estimated: false,
  };

  describe.each(["promptTokens", "completionTokens", "cachedTokens"])("%s validation", (field) => {
    it.each([-1, 0.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, "100", null, undefined, true])(
      "rejects malformed usage %p rather than computing a debit",
      (value) => {
        expect(() => service.computeBilling({ ...validInput, [field]: value } as never)).toThrow(RangeError);
      },
    );
  });

  it.each([0, -1, NaN, Infinity, -Infinity, "1", null, undefined])("rejects invalid multiplier %p", (multiplier) => {
    expect(() => service.computeBilling({ ...validInput, multiplier } as never)).toThrow(RangeError);
  });

  it("rejects an unsafe usage sum even when a fractional multiplier would reduce it", () => {
    expect(() => service.computeBilling({ ...validInput, promptTokens: Number.MAX_SAFE_INTEGER, multiplier: 0.5 }))
      .toThrow(RangeError);
  });

  it.each([Number.MAX_SAFE_INTEGER, Number.MAX_VALUE])("rejects unsafe debit with multiplier %p", (multiplier) => {
    expect(() => service.computeBilling({ ...validInput, multiplier })).toThrow(RangeError);
  });

  it("accepts the largest safe debit without changing pricing", () => {
    expect(service.computeBilling({ ...validInput, promptTokens: Number.MAX_SAFE_INTEGER, completionTokens: 0, multiplier: 1 }).billedTokens)
      .toBe(Number.MAX_SAFE_INTEGER);
  });

  it("preserves fractional multipliers below one and rounds up", () => {
    expect(service.computeBilling({ ...validInput, multiplier: 0.5 }).billedTokens).toBe(76);
  });
});
