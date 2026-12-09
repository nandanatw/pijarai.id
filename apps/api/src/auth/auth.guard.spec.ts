import { CustomerRole } from "@pijarai/types";
import { JwtAuthGuard, ROLES_KEY } from "./auth.guard";

/**
 * L1 regression: a state-changing admin request WITHOUT an `Origin` header must
 * still be rejected by the origin gate (fail closed). Previously the guard could
 * be misread as skipping the check when the header was absent; this locks in the
 * intended behaviour so a captured cookie cannot bypass it.
 */
describe("JwtAuthGuard admin origin gate", () => {
  function makeGuard(method: string, origin: string | undefined) {
    const staff = {
      requireOrigin: jest.fn((sent?: string) => {
        if (sent !== "https://console.example.org") throw new Error("Untrusted console origin");
      }),
      authenticate: jest.fn(async () => ({ id: "staff", role: CustomerRole.ADMIN })),
    };
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ROLES_KEY ? [CustomerRole.ADMIN] : false,
      ),
    };
    const guard = new JwtAuthGuard({} as never, reflector as never, staff as never);
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ method, headers: { origin }, user: undefined }),
        getResponse: () => ({ header: jest.fn() }),
      }),
    };
    return { guard, context, staff };
  }

  it("rejects a POST with no Origin header", async () => {
    const { guard, context, staff } = makeGuard("POST", undefined);
    await expect(guard.canActivate(context as never)).rejects.toThrow("Untrusted console origin");
    expect(staff.requireOrigin).toHaveBeenCalledWith(undefined);
  });

  it("rejects a POST whose Origin does not match the trusted console", async () => {
    const { guard, context } = makeGuard("PATCH", "https://evil.example.org");
    await expect(guard.canActivate(context as never)).rejects.toThrow("Untrusted console origin");
  });

  it("allows a POST carrying the exact trusted Origin", async () => {
    const { guard, context } = makeGuard("POST", "https://console.example.org");
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it("allows a GET without an Origin header (navigation/health)", async () => {
    const { guard, context, staff } = makeGuard("GET", undefined);
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(staff.requireOrigin).not.toHaveBeenCalled();
  });
});
