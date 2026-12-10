import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { CustomerRole, StaffPermission } from "@pijarai/types";
import { ANY_STAFF_PERMISSION, JwtAuthGuard, ROLES_KEY } from "./auth.guard";

const adminRoles = [CustomerRole.ADMIN];

function contextFor(method: string, headers: Record<string, string | undefined>) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ method, headers, user: undefined }),
      getResponse: () => ({ header: jest.fn() }),
    }),
  };
}

function makeGuard(overrides: {
  authenticate?: jest.Mock;
  verifyAccessToken?: jest.Mock;
  requireOrigin?: jest.Mock;
} = {}) {
  const staff = {
    authenticate: overrides.authenticate ?? jest.fn().mockResolvedValue({
      id: "staff",
      role: CustomerRole.ADMIN,
      staffRole: "owner",
      permissions: [StaffPermission.FINANCE_READ],
    }),
    requireOrigin: overrides.requireOrigin ?? jest.fn(),
  };
  const auth = {
    verifyAccessToken: overrides.verifyAccessToken ?? jest.fn().mockResolvedValue({ id: "cust", role: CustomerRole.CUSTOMER }),
  };
  const reflector = {
    getAllAndOverride: (key: string) => (key === ROLES_KEY ? adminRoles : undefined),
  };
  const guard = new JwtAuthGuard(auth as never, reflector as never, staff as never);
  const contextForMethod = (method: string, headers: Record<string, string | undefined>) => {
    const context = contextFor(method, headers);
    context.getHandler = () => {
      const fn = () => undefined;
      Reflect.defineMetadata("staffPermission", StaffPermission.FINANCE_READ, fn);
      return fn;
    };
    return context;
  };
  return { guard, contextForMethod };
}

function permissionGuard(user: Record<string, unknown>, permission: string) {
  const staff = {
    authenticate: jest.fn().mockResolvedValue({ id: "staff", role: CustomerRole.ADMIN, ...user }),
    requireOrigin: jest.fn(),
  };
  const reflector = {
    getAllAndOverride: (key: string) => (key === ROLES_KEY ? adminRoles : undefined),
  };
  const guard = new JwtAuthGuard({ verifyAccessToken: jest.fn() } as never, reflector as never, staff as never);
  const context = contextFor("GET", { cookie: "__Host-pijar_staff=token" });
  context.getHandler = () => {
    const fn = () => undefined;
    Reflect.defineMetadata("staffPermission", permission, fn);
    return fn;
  };
  return { guard, context };
}

describe("staff principal matrix", () => {
  it("rejects an admin GET with no staff cookie", async () => {
    const { guard, contextForMethod } = makeGuard({
      authenticate: jest.fn().mockRejectedValue(new UnauthorizedException()),
    });
    await expect(guard.canActivate(contextForMethod("GET", {}) as never)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects a customer bearer token on an admin route", async () => {
    const { guard, contextForMethod } = makeGuard({
      authenticate: jest.fn().mockRejectedValue(new UnauthorizedException()),
      verifyAccessToken: jest.fn(),
    });
    await expect(
      guard.canActivate(contextForMethod("GET", { authorization: "Bearer customer.jwt" }) as never),
    ).rejects.toThrow(UnauthorizedException);
  });

  it("accepts an active staff cookie", async () => {
    const { guard, contextForMethod } = makeGuard();
    await expect(
      guard.canActivate(contextForMethod("GET", { cookie: "__Host-pijar_staff=token" }) as never),
    ).resolves.toBe(true);
  });

  it("rejects revoked, expired, and disabled staff sessions", async () => {
    for (const error of [new UnauthorizedException(), new UnauthorizedException(), new UnauthorizedException()]) {
      const { guard, contextForMethod } = makeGuard({ authenticate: jest.fn().mockRejectedValue(error) });
      await expect(
        guard.canActivate(contextForMethod("GET", { cookie: "__Host-pijar_staff=token" }) as never),
      ).rejects.toThrow(UnauthorizedException);
    }
  });

  it("rejects a state-changing staff request without the exact Origin", async () => {
    const { guard, contextForMethod } = makeGuard({
      requireOrigin: jest.fn(() => {
        throw new ForbiddenException("Untrusted console origin");
      }),
    });
    await expect(
      guard.canActivate(contextForMethod("POST", { cookie: "__Host-pijar_staff=token" }) as never),
    ).rejects.toThrow(ForbiddenException);
  });

  it("accepts a state-changing staff request with the exact Origin", async () => {
    const requireOrigin = jest.fn();
    const { guard, contextForMethod } = makeGuard({ requireOrigin });
    await expect(
      guard.canActivate(
        contextForMethod("POST", {
          cookie: "__Host-pijar_staff=token",
          origin: "https://console.example.org",
        }) as never,
      ),
    ).resolves.toBe(true);
    expect(requireOrigin).toHaveBeenCalledWith("https://console.example.org");
  });
});

describe("staff permission matrix", () => {
  it("denies a staff account without the required permission", async () => {
    const { guard, context } = permissionGuard({ staffRole: "staff", permissions: [] }, StaffPermission.FINANCE_MUTATE);
    await expect(guard.canActivate(context as never)).rejects.toThrow(ForbiddenException);
  });

  it("denies a staff account holding a different permission", async () => {
    const { guard, context } = permissionGuard(
      { staffRole: "staff", permissions: [StaffPermission.FINANCE_READ] },
      StaffPermission.FINANCE_MUTATE,
    );
    await expect(guard.canActivate(context as never)).rejects.toThrow(ForbiddenException);
  });

  it("allows a staff account holding the required permission", async () => {
    const { guard, context } = permissionGuard(
      { staffRole: "staff", permissions: [StaffPermission.FINANCE_MUTATE] },
      StaffPermission.FINANCE_MUTATE,
    );
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it("lets the owner bypass the permission check", async () => {
    const { guard, context } = permissionGuard({ staffRole: "owner", permissions: [] }, StaffPermission.BACKUPS_MANAGE);
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it("denies by default when an admin route has no permission metadata", async () => {
    const staff = {
      authenticate: jest.fn().mockResolvedValue({ id: "staff", role: CustomerRole.ADMIN, staffRole: "staff", permissions: [] }),
      requireOrigin: jest.fn(),
    };
    const reflector = {
      getAllAndOverride: (key: string) => (key === ROLES_KEY ? adminRoles : undefined),
    };
    const guard = new JwtAuthGuard({ verifyAccessToken: jest.fn() } as never, reflector as never, staff as never);
    await expect(
      guard.canActivate(contextFor("GET", { cookie: "__Host-pijar_staff=token" }) as never),
    ).rejects.toThrow(ForbiddenException);
  });

  it("allows an AnyStaff route for a staff account without permissions", async () => {
    const staff = {
      authenticate: jest.fn().mockResolvedValue({ id: "staff", role: CustomerRole.ADMIN, staffRole: "staff", permissions: [] }),
      requireOrigin: jest.fn(),
    };
    const reflector = {
      getAllAndOverride: (key: string) => (key === ROLES_KEY ? adminRoles : undefined),
    };
    const guard = new JwtAuthGuard({ verifyAccessToken: jest.fn() } as never, reflector as never, staff as never);
    const context = contextFor("GET", { cookie: "__Host-pijar_staff=token" });
    context.getHandler = () => {
      const fn = () => undefined;
      Reflect.defineMetadata("staffPermission", ANY_STAFF_PERMISSION, fn);
      return fn;
    };
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });
});
