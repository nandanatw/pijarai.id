import { AdminModelsController } from "./admin-models.controller";

/**
 * Sync must upsert the real catalog and DISABLE any model that is no longer
 * offered upstream (e.g. stale seed placeholders), so the public catalog never
 * exposes ids the edge will reject.
 *
 * It must NOT clobber a deliberate admin disable, and prune must not delete
 * admin-disabled rows (otherwise the next sync resurrects them enabled).
 */
describe("AdminModelsController.sync", () => {
  function makeController(upstreamModels: Array<{ id: string; provider: string; displayName: string; tier: string; multiplier: number }>) {
    const upserts: string[] = [];
    const prisma = {
      model: {
        upsert: jest.fn(async ({ where }: { where: { upstreamModelId: string } }) => {
          upserts.push(where.upstreamModelId);
          return {};
        }),
        updateMany: jest.fn(async ({ where }: { where: { upstreamModelId: { notIn: string[] } } }) => {
          // Fake: pretend two stale rows matched.
          return { count: where.upstreamModelId.notIn.includes("mimo-7b") ? 2 : 0 };
        }),
        deleteMany: jest.fn(async () => ({ count: 3 })),
      },
    };
    const upstream = { listModels: jest.fn(async () => upstreamModels) };
    const modelHealth = { probe: jest.fn(async () => ({ results: [], summary: { ok: 0 } })) };
    return {
      controller: new AdminModelsController(prisma as never, upstream as never, modelHealth as never),
      prisma,
      upserts,
    };
  }

  it("upserts catalog models and disables those no longer offered", async () => {
    const { controller, prisma, upserts } = makeController([
      { id: "weizerouter-regular/wz/ministral-3-3b", provider: "weizerouter", displayName: "wz/ministral-3-3b", tier: "REGULAR", multiplier: 1 },
      { id: "weizerouter-premium/claude-opus-5", provider: "weizerouter", displayName: "claude-opus-5", tier: "PREMIUM", multiplier: 1 },
    ]);
    const result = await controller.sync();
    expect(upserts).toEqual([
      "weizerouter-regular/wz/ministral-3-3b",
      "weizerouter-premium/claude-opus-5",
    ]);
    // Admin-disabled rows are excluded from the mass-disable.
    expect(prisma.model.updateMany).toHaveBeenCalledWith({
      where: { upstreamModelId: { notIn: upserts }, enabled: true, disabledByAdmin: false },
      data: { enabled: false },
    });
    expect(result).toEqual({ synced: 2, disabled: 0 });
  });

  it("does not clobber admin state on the update path", async () => {
    const { controller, prisma } = makeController([
      { id: "weizerouter-premium/claude-x", provider: "weizerouter", displayName: "claude-x", tier: "PREMIUM", multiplier: 1 },
    ]);
    await controller.sync();
    const update = (prisma.model.upsert as jest.Mock).mock.calls[0]![0].update;
    expect(update).not.toHaveProperty("enabled");
    expect(update).not.toHaveProperty("disabledByAdmin");
  });

  it("reports how many stale models were disabled", async () => {
    const { controller } = makeController([
      { id: "mimo-7b", provider: "x", displayName: "x", tier: "REGULAR", multiplier: 1 },
    ]);
    const result = await controller.sync();
    expect(result.disabled).toBe(2);
  });

  it("skips the mass-disable when upstream returns an empty catalog", async () => {
    const { controller, prisma } = makeController([]);
    const result = await controller.sync();
    expect(result).toEqual({ synced: 0, disabled: 0, skipped: true });
    expect(prisma.model.upsert).not.toHaveBeenCalled();
    expect(prisma.model.updateMany).not.toHaveBeenCalled();
  });

  it("prune deletes only auto-disabled rows, never admin-disabled ones", async () => {
    const { controller, prisma } = makeController([]);
    const result = await controller.pruneDisabled();
    expect(prisma.model.deleteMany).toHaveBeenCalledWith({
      where: { enabled: false, disabledByAdmin: false },
    });
    expect(result).toEqual({ deleted: 3 });
  });
});
