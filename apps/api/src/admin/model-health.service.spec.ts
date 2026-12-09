import { TokenTier } from "@pijarai/types";
import { ModelHealthService } from "./model-health.service";

/**
 * The catalog probe must run as a background job (not inline in the request) so
 * a multi-minute sweep never exceeds the proxy timeout. status() returns live
 * progress; the caller polls it. A slow model must not block the job.
 */
describe("ModelHealthService background probe", () => {
  function makeService(opts: {
    mirrorKey?: string;
    modelCount?: number;
    probeDelayMs?: number;
    throwOn?: (id: string) => unknown;
  }) {
    const prisma = {
      nineRouterKey: {
        findFirst: jest.fn(async () =>
          opts.mirrorKey ? { nrKeyCiphertext: "enc" } : null,
        ),
      },
      model: {
        findMany: jest.fn(async () =>
          Array.from({ length: opts.modelCount ?? 3 }, (_, i) => ({
            upstreamModelId: `weizerouter-regular/wz/m${i}`,
            tier: TokenTier.REGULAR,
          })),
        ),
      },
    };
    const crypto = { decrypt: jest.fn(() => opts.mirrorKey ?? "mirror") };
    const upstream = {
      chat: jest.fn(async ({ request }: { request: { model: string } }) => {
        if (opts.throwOn) {
          const err = opts.throwOn(request.model);
          if (err) throw err;
        }
        await new Promise((r) => setTimeout(r, opts.probeDelayMs ?? 1));
        return { body: {}, usage: null };
      }),
    };
    const service = new ModelHealthService(prisma as never, crypto as never, upstream as never);
    return { service, prisma, upstream };
  }

  it("reports no_key without probing when no mirror key exists", async () => {
    const { service, upstream } = makeService({ mirrorKey: undefined });
    const status = await service.start();
    expect(status.error).toBe("no_key");
    expect(status.done).toBe(true);
    expect(upstream.chat).not.toHaveBeenCalled();
  });

  it("returns immediately and marks the job running (does not await the sweep)", async () => {
    const { service } = makeService({ mirrorKey: "m", modelCount: 6, probeDelayMs: 20 });
    const started = Date.now();
    const status = await service.start();
    // 6 models * ~20ms would be ~30ms serial; start() must return in a few ms.
    expect(Date.now() - started).toBeLessThan(15);
    expect(status.running).toBe(true);
    expect(status.total).toBe(6);

    // Poll until done.
    let snap = service.status();
    for (let i = 0; i < 50 && !snap.done; i++) {
      await new Promise((r) => setTimeout(r, 10));
      snap = service.status();
    }
    expect(snap.done).toBe(true);
    expect(snap.running).toBe(false);
    expect(snap.completed).toBe(6);
    expect(snap.summary.ok).toBe(6);
    expect(snap.results).toHaveLength(6);
  });

  it("classifies revoked and busy without blocking other models", async () => {
    const { service } = makeService({
      mirrorKey: "m",
      modelCount: 3,
      throwOn: (id) => {
        if (id.endsWith("m0")) return Object.assign(new Error("api_key_revoked"), { status: 401 });
        if (id.endsWith("m1")) return Object.assign(new Error("server_busy"), { status: 429 });
        return null; // m2 ok
      },
    });
    await service.start();
    let snap = service.status();
    for (let i = 0; i < 50 && !snap.done; i++) {
      await new Promise((r) => setTimeout(r, 10));
      snap = service.status();
    }
    const byId = Object.fromEntries(snap.results.map((r) => [r.upstreamModelId, r.status]));
    expect(byId["weizerouter-regular/wz/m0"]).toBe("revoked");
    expect(byId["weizerouter-regular/wz/m1"]).toBe("busy");
    expect(byId["weizerouter-regular/wz/m2"]).toBe("ok");
    expect(snap.summary.revoked).toBe(1);
    expect(snap.summary.busy).toBe(1);
    expect(snap.summary.ok).toBe(1);
  });

  it("reuses the running job instead of starting a second sweep", async () => {
    const { service } = makeService({ mirrorKey: "m", modelCount: 10, probeDelayMs: 15 });
    const first = await service.start();
    const second = await service.start();
    expect(first.total).toBe(10);
    // Second start() must NOT reset progress or double the model list.
    expect(second.running).toBe(true);
    expect(service.status().total).toBe(10);
  });
});
