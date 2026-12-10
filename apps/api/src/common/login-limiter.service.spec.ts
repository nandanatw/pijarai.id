import { LoginLimiterService } from "./login-limiter.service";

function makeLimiter(redis: Record<string, jest.Mock>) {
  return new LoginLimiterService(redis as never);
}

describe("LoginLimiterService staff lockout", () => {
  it("keys staff attempts by normalized email plus IP", async () => {
    const store = new Map<string, number>();
    const redis = {
      get: jest.fn(async (key: string) => String(store.get(key) ?? 0)),
      ttl: jest.fn(async (key: string) => (store.has(key) ? 900 : -2)),
      incr: jest.fn(async (key: string) => {
        const next = (store.get(key) ?? 0) + 1;
        store.set(key, next);
        return next;
      }),
      expire: jest.fn(async () => 1),
      del: jest.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
    };
    const limiter = makeLimiter(redis);

    for (let i = 0; i < 5; i += 1) {
      const state = await limiter.recordStaffFailure(" Staff@Example.org ", "192.0.2.4");
      expect(state.locked).toBe(i === 4);
    }
    expect(redis.incr).toHaveBeenCalledWith("login:fail:staff@example.org|192.0.2.4");

    const blocked = await limiter.checkStaff("staff@example.org", "192.0.2.4");
    expect(blocked.locked).toBe(true);
    const otherIp = await limiter.checkStaff("staff@example.org", "192.0.2.5");
    expect(otherIp.locked).toBe(false);

    await limiter.recordStaffSuccess("staff@example.org", "192.0.2.4");
    expect((await limiter.checkStaff("staff@example.org", "192.0.2.4")).locked).toBe(false);
  });

  it("falls back to an in-process lockout when Redis is down", async () => {
    const redis = {
      get: jest.fn(async () => {
        throw new Error("redis down");
      }),
      ttl: jest.fn(),
      incr: jest.fn(async () => {
        throw new Error("redis down");
      }),
      expire: jest.fn(),
      del: jest.fn(),
    };
    const limiter = makeLimiter(redis);

    for (let i = 0; i < 5; i += 1) {
      await limiter.recordStaffFailure("staff@example.org", "192.0.2.6");
    }
    const state = await limiter.checkStaff("staff@example.org", "192.0.2.6");
    expect(state.locked).toBe(true);
    expect(state.retryAfter).toBeGreaterThan(0);

    await limiter.recordStaffSuccess("staff@example.org", "192.0.2.6");
    expect((await limiter.checkStaff("staff@example.org", "192.0.2.6")).locked).toBe(false);
  });
});
