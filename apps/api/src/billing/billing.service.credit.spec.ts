import { TokenTier } from "@pijarai/types";
import { BadRequestException } from "@nestjs/common";
import { BillingService } from "./billing.service";

/**
 * Transaction-level tests for the money paths. A fake `$transaction` runs the
 * callback against a tx object, so we assert on lock ordering, idempotency, and
 * the negative-balance guard without a real database.
 */
describe("BillingService (credit / release)", () => {
  function makeService(init: {
    balanceTokens?: bigint;
    existingLedger?: { balanceAfter: bigint } | null;
  }) {
    const state = {
      balanceTokens: init.balanceTokens ?? 0n,
      updates: [] as bigint[],
      createdLedger: [] as unknown[],
    };
    const tx = {
      auditLog: { create: jest.fn() },
      $executeRaw: jest.fn(async () => 1),
      $queryRaw: jest.fn(async () => [{ balanceTokens: state.balanceTokens }]),
      tokenLedger: {
        findUnique: jest.fn(async () => init.existingLedger ?? null),
        create: jest.fn(async ({ data }: { data: unknown }) => {
          state.createdLedger.push(data);
          return data;
        }),
      },
      tokenVault: {
        update: jest.fn(async ({ data }: { data: { balanceTokens: bigint } }) => {
          state.balanceTokens = data.balanceTokens;
          state.updates.push(data.balanceTokens);
          return data;
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (run: (t: typeof tx) => Promise<unknown>) => run(tx)),
    };
    return { service: new BillingService(prisma as never), tx, state };
  }

  it("credits a vault and returns the new balance", async () => {
    const { service, tx } = makeService({ balanceTokens: 100n });
    const result = await service.credit({
      customerId: "c1",
      vaultId: "v1",
      tier: TokenTier.REGULAR,
      tokens: 50,
      type: "REFUND",
      idempotencyKey: "k1",
      auditAction: "FINANCE_REFUND",
      actorType: "ADMIN",
    });
    expect(result.credited).toBe(true);
    expect(result.balanceAfter).toBe(150n);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it("takes the advisory lock before checking idempotency", async () => {
    const { service, tx } = makeService({ balanceTokens: 100n });
    const order: string[] = [];
    tx.$executeRaw.mockImplementation(async () => {
      order.push("lock");
      return 1;
    });
    tx.tokenLedger.findUnique.mockImplementation(async () => {
      order.push("check");
      return null;
    });
    await service.credit({
      customerId: "c1",
      vaultId: "v1",
      tier: TokenTier.REGULAR,
      tokens: 10,
      type: "REFUND",
      idempotencyKey: "k2",
      actorType: "ADMIN",
    });
    expect(order[0]).toBe("lock");
  });

  it("is idempotent: an existing ledger key is a no-op", async () => {
    const { service, state } = makeService({
      balanceTokens: 100n,
      existingLedger: { balanceAfter: 999n },
    });
    const result = await service.credit({
      customerId: "c1",
      vaultId: "v1",
      tier: TokenTier.REGULAR,
      tokens: 50,
      type: "REFUND",
      idempotencyKey: "dup",
      actorType: "ADMIN",
    });
    expect(result.credited).toBe(false);
    expect(result.balanceAfter).toBe(999n);
    expect(state.updates).toHaveLength(0);
  });

  it("rejects a debit larger than the balance (no negative balance)", async () => {
    const { service, state } = makeService({ balanceTokens: 30n });
    await expect(
      service.credit({
        customerId: "c1",
        vaultId: "v1",
        tier: TokenTier.REGULAR,
        tokens: -100,
        type: "ADJUSTMENT",
        idempotencyKey: "k3",
        actorType: "ADMIN",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(state.updates).toHaveLength(0);
  });
});
