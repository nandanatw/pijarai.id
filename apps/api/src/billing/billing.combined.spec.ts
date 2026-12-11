import { TokenTier } from "@pijarai/types";
import { BillingService } from "./billing.service";

/**
 * Combined-balance invariant: a customer has ONE spendable pool. Premium and
 * Regular models debit the same vault, only the per-model multiplier differs.
 */
describe("BillingService combined balance", () => {
  function makeService(init: {
    balance: bigint;
    holds?: bigint;
    vaultTier?: TokenTier;
  }) {
    const state = { balance: init.balance, updated: [] as bigint[] };
    const ledger: Array<Record<string, unknown>> = [];
    const tx = {
      $executeRaw: jest.fn(async () => 1),
      $queryRaw: jest.fn(async () => [{ balanceTokens: state.balance, activeHolds: init.holds ?? 0n }]),
      balanceHold: {
        create: jest.fn(async (args: { data: Record<string, unknown> }) => args.data),
        findUnique: jest.fn(async () => ({
          id: "h1",
          vaultId: "v1",
          customerId: "c1",
          tier: TokenTier.PREMIUM,
          status: "ACTIVE",
        })),
        update: jest.fn(async () => ({})),
      },
      tokenVault: {
        update: jest.fn(async ({ data }: { data: { balanceTokens: bigint } }) => {
          state.balance = data.balanceTokens;
          state.updated.push(data.balanceTokens);
          return data;
        }),
        findUnique: jest.fn(async () => ({ balanceTokens: state.balance })),
      },
      tokenLedger: {
        findUnique: jest.fn(async () => null),
        create: jest.fn(async (args: { data: Record<string, unknown> }) => {
          ledger.push(args.data);
          return args.data;
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      tokenVault: {
        upsert: jest.fn(async () => ({ id: "v1", tier: TokenTier.REGULAR, monthlyTokenQuota: 0n })),
        findUnique: jest.fn(async () => ({ id: "v1", tier: TokenTier.REGULAR, balanceTokens: state.balance, monthlyTokenQuota: 0n })),
      },
      balanceHold: { aggregate: jest.fn(async () => ({ _sum: { tokens: init.holds ?? 0n } })) },
      usageRecord: { aggregate: jest.fn(async () => ({ _sum: { billedTokens: 0n } })) },
    };
    return { service: new BillingService(prisma as never), tx, prisma, ledger, state };
  }

  it("holds and settles Premium usage against the same single vault", async () => {
    const { service, tx, ledger } = makeService({ balance: 1_000n });
    const ok = await service.hold({
      customerId: "c1",
      vaultId: "v1",
      tier: TokenTier.PREMIUM,
      requestId: "req-1",
      tokens: 300,
    });
    expect(ok).toBe(true);
    // The hold records the MODEL tier for reporting...
    expect(tx.balanceHold.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ vaultId: "v1", tier: TokenTier.PREMIUM }),
    });

    const result = await service.settle({ requestId: "req-1", billedTokens: 250 });
    expect(result).toEqual({ settled: true, balanceAfter: 750n, debitedTokens: 250 });
    // ...while the vault debited is the one combined vault.
    expect(ledger[0]).toMatchObject({ vaultId: "v1", tier: TokenTier.PREMIUM, tokens: -250n });
  });

  it("does not block a request when another tier has no separate balance", async () => {
    const { service } = makeService({ balance: 500n });
    // 1000 tokens held against a 500 balance -> rejected, tier-independent.
    await expect(
      service.hold({ customerId: "c1", vaultId: "v1", tier: TokenTier.PREMIUM, requestId: "r", tokens: 1_000 }),
    ).resolves.toBe(false);
  });

  it("never reports the balance below zero when usage exceeds the pool", async () => {
    const { service } = makeService({ balance: 100n });
    const result = await service.settle({ requestId: "req-2", billedTokens: 900 });
    expect(result).toEqual({ settled: true, balanceAfter: 0n, debitedTokens: 100 });
  });

  it("returns exactly one combined balance card", async () => {
    const { service } = makeService({ balance: 42n, holds: 2n });
    const balances = await service.getBalances("c1");
    expect(balances).toHaveLength(1);
    expect(balances[0]).toMatchObject({
      kind: "COMBINED",
      balanceTokens: 42,
      activeHolds: 2,
      availableTokens: 40,
    });
  });
});