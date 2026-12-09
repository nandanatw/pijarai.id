import { BillingService } from "./billing.service";

/**
 * H2 regression: `settle` clamps the ledger debit to the available balance, so
 * the returned `debitedTokens` must be the clamped amount. The gateway records
 * that value on `UsageRecord.billedTokens`, keeping Σ ledger == Σ usage.
 */
describe("BillingService.settle", () => {
  function makeService(init: {
    balanceTokens: bigint;
    alreadySettled?: { balanceAfter: bigint; tokens: bigint } | null;
  }) {
    const ledgerCreates: Array<{ tokens: bigint; balanceAfter: bigint }> = [];
    const tx = {
      $executeRaw: jest.fn(async () => 1),
      $queryRaw: jest.fn(async () => [{ balanceTokens: init.balanceTokens }]),
      balanceHold: {
        findUnique: jest.fn(async () => ({
          id: "h1",
          vaultId: "v1",
          customerId: "c1",
          tier: "REGULAR",
          status: "ACTIVE",
        })),
        update: jest.fn(async () => ({})),
      },
      tokenVault: {
        update: jest.fn(async () => ({})),
        findUnique: jest.fn(async () => ({ balanceTokens: init.balanceTokens })),
      },
      tokenLedger: {
        findUnique: jest.fn(async () => init.alreadySettled ?? null),
        create: jest.fn(async ({ data }: { data: { tokens: bigint; balanceAfter: bigint } }) => {
          ledgerCreates.push({ tokens: data.tokens, balanceAfter: data.balanceAfter });
          return data;
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (run: (t: typeof tx) => Promise<unknown>) => run(tx)),
    };
    return { service: new BillingService(prisma as never), tx, ledgerCreates };
  }

  it("returns the full debited amount when the balance covers it", async () => {
    const { service, ledgerCreates } = makeService({ balanceTokens: 1_000n });
    const result = await service.settle({ requestId: "r1", billedTokens: 400 });
    expect(result).toEqual({ settled: true, balanceAfter: 600n, debitedTokens: 400 });
    expect(ledgerCreates[0]).toEqual({ tokens: -400n, balanceAfter: 600n });
  });

  it("clamps the debit to the balance and reports the clamped amount", async () => {
    const { service, ledgerCreates } = makeService({ balanceTokens: 100n });
    const result = await service.settle({ requestId: "r2", billedTokens: 500 });
    expect(result).toEqual({ settled: true, balanceAfter: 0n, debitedTokens: 100 });
    // Ledger sum (-100) equals the reported debit, never the requested 500.
    expect(ledgerCreates[0]).toEqual({ tokens: -100n, balanceAfter: 0n });
    expect(Number(-ledgerCreates[0]!.tokens)).toBe(result.debitedTokens);
  });

  it("reports the original debit when the request was already settled", async () => {
    const { service, ledgerCreates } = makeService({
      balanceTokens: 600n,
      alreadySettled: { balanceAfter: 600n, tokens: -400n },
    });
    const result = await service.settle({ requestId: "r1", billedTokens: 400 });
    expect(result).toEqual({ settled: false, balanceAfter: 600n, debitedTokens: 400 });
    expect(ledgerCreates).toHaveLength(0);
  });
});
