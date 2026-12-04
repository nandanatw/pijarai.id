import { BillingService } from "./billing.service";

/**
 * `release` must be safe to call twice for the same requestId: the second call
 * must not attempt a duplicate HOLD_RELEASE ledger insert (which would hit the
 * unique idempotencyKey and throw).
 */
describe("BillingService.release idempotency", () => {
  function makeService(existingRelease: boolean) {
    const ledgerCreates: unknown[] = [];
    const tx = {
      $executeRaw: jest.fn(async () => 1),
      balanceHold: {
        findUnique: jest.fn(async () => ({ id: "h1", vaultId: "v1", status: "ACTIVE" })),
        update: jest.fn(async () => ({})),
      },
      tokenLedger: {
        findUnique: jest.fn(async () => (existingRelease ? { id: "l1" } : null)),
        create: jest.fn(async ({ data }: { data: unknown }) => {
          ledgerCreates.push(data);
          return data;
        }),
      },
      tokenVault: { findUnique: jest.fn(async () => ({ balanceTokens: 0n })) },
    };
    const prisma = {
      $transaction: jest.fn(async (run: (t: typeof tx) => Promise<unknown>) => run(tx)),
    };
    return { service: new BillingService(prisma as never), tx, ledgerCreates };
  }

  it("writes a HOLD_RELEASE row on the first call", async () => {
    const { service, ledgerCreates } = makeService(false);
    await service.release("req-1");
    expect(ledgerCreates).toHaveLength(1);
  });

  it("does nothing when a release row already exists", async () => {
    const { service, ledgerCreates, tx } = makeService(true);
    await service.release("req-1");
    expect(ledgerCreates).toHaveLength(0);
    expect(tx.balanceHold.update).not.toHaveBeenCalled();
  });
});
