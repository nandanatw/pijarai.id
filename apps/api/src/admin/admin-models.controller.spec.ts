import { AdminModelsController } from "./admin-models.controller";

/**
 * Sync must upsert the real catalog and DISABLE any model that is no longer
 * offered upstream (e.g. stale seed placeholders), so the public catalog never
 * exposes ids the edge will reject.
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
      },
    };
    const upstream = { listModels: jest.fn(async () => upstreamModels) };
    return {
      controller: new AdminModelsController(prisma as never, upstream as never),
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
    expect(prisma.model.updateMany).toHaveBeenCalledWith({
      where: { upstreamModelId: { notIn: upserts }, enabled: true },
      data: { enabled: false },
    });
    expect(result).toEqual({ synced: 2, disabled: 0 });
  });

  it("reports how many stale models were disabled", async () => {
    const { controller } = makeController([
      { id: "mimo-7b", provider: "x", displayName: "x", tier: "REGULAR", multiplier: 1 },
    ]);
    const result = await controller.sync();
    expect(result.disabled).toBe(2);
  });
});
