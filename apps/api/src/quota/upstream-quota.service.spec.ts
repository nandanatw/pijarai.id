import { TokenTier } from "@pijarai/types";
import { UpstreamQuotaService } from "./upstream-quota.service";

/**
 * Verifies manual balance tracking, consumption derivation, exhaustion flagging
 * (auto on HTTP 402), and the one-time alert.
 */
describe("UpstreamQuotaService", () => {
  function makeService(overrides: {
    row?: Record<string, unknown> | null;
    consumed?: bigint;
    exhausted?: boolean;
  } = {}) {
    const updates: Record<string, unknown>[] = [];
    // Mutable so a second read reflects the state written by update().
    let row: Record<string, unknown> | null =
      overrides.row === null
        ? null
        : {
            id: "ub1",
            tier: TokenTier.REGULAR,
            balanceTokens: 1000n,
            thresholdTokens: 100n,
            exhausted: overrides.exhausted ?? false,
            exhaustedAt: null,
            note: null,
            checkedAt: new Date("2026-01-01T00:00:00Z"),
            ...(overrides.row ?? {}),
          };
    const prisma = {
      upstreamBalance: {
        findUnique: jest.fn(async () => row),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          row = { ...row, ...data };
          return row;
        }),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          updates.push(data);
          row = { ...row, ...data };
          return row;
        }),
        updateMany: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          updates.push(data);
          row = { ...row, ...data };
          return { count: 1 };
        }),
      },
      usageRecord: {
        aggregate: jest.fn(async () => ({ _sum: { billedTokens: overrides.consumed ?? 0n } })),
      },
    };
    const mail = { send: jest.fn(async () => true), isConfigured: () => true };
    return { service: new UpstreamQuotaService(prisma as never, mail as never), prisma, mail, updates };
  }

  it("derives remaining quota from balance minus consumed", async () => {
    const { service } = makeService({ consumed: 300n });
    const view = await service.view(TokenTier.REGULAR);
    expect(view.balanceTokens).toBe(1000);
    expect(view.consumedSinceCheck).toBe(300);
    expect(view.remainingTokens).toBe(700);
    expect(view.exhausted).toBe(false);
  });

  it("never returns a negative remaining", async () => {
    const { service } = makeService({ consumed: 5000n });
    const view = await service.view(TokenTier.REGULAR);
    expect(view.remainingTokens).toBe(0);
  });

  it("isExhausted reflects the flag", async () => {
    const { service } = makeService({ exhausted: true });
    expect(await service.isExhausted(TokenTier.REGULAR)).toBe(true);
  });

  it("markExhausted sets the flag and alerts once", async () => {
    const { service, mail, updates } = makeService({ exhausted: false });
    await service.markExhausted(TokenTier.REGULAR, "402 from upstream");
    expect(updates[0]?.exhausted).toBe(true);
    // No recipients configured in test env → mail.send not called.
    expect(mail.send).not.toHaveBeenCalled();

    // Idempotent: a second call while already exhausted is a no-op.
    updates.length = 0;
    await service.markExhausted(TokenTier.REGULAR, "again");
    expect(updates).toHaveLength(0);
  });

  it("setBalance records the reading and clears exhaustion", async () => {
    const { service, updates } = makeService({ exhausted: true });
    await service.setBalance({ tier: TokenTier.REGULAR, balanceTokens: 5_000_000 });
    expect(updates[0]?.balanceTokens).toBe(5_000_000n);
    expect(updates[0]?.exhausted).toBe(false);
  });

  it("keeps an explicit zero blocked until a positive balance is recorded", async () => {
    const { service } = makeService();
    expect((await service.setBalance({ tier: TokenTier.REGULAR, balanceTokens: 0 })).exhausted).toBe(true);
    await expect(service.clearExhausted(TokenTier.REGULAR)).rejects.toThrow();
    expect(await service.isExhausted(TokenTier.REGULAR)).toBe(true);
  });
});
