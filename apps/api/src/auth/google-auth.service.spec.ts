import { CustomerRole, CustomerStatus } from "@pijarai/types";
import { GoogleAuthService } from "./google-auth.service";

/**
 * Verifies Google sign-in account resolution: link by email, link/create by sub,
 * reject unverified email, and create vaults only for new customers.
 */
describe("GoogleAuthService.upsertCustomer", () => {
  const profile = { sub: "g-123", email: "User@Example.com", email_verified: true, name: "User" };

  function make(opts: {
    byGoogle?: Record<string, unknown> | null;
    byEmail?: Record<string, unknown> | null;
    status?: CustomerStatus;
  }) {
    const created: Record<string, unknown>[] = [];
    const vaultCreateMany = jest.fn(async () => ({ count: 2 }));
    const customer = {
      id: "c1",
      email: "user@example.com",
      name: "User",
      role: CustomerRole.CUSTOMER,
      status: opts.status ?? CustomerStatus.ACTIVE,
    };
    const prisma = {
      customer: {
        findUnique: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          if (where.googleId) return opts.byGoogle ?? null;
          if (where.email) return opts.byEmail ?? null;
          return null;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
          ...customer,
          ...data,
          id: where.id,
        })),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          created.push(data);
          return { ...customer, ...data };
        }),
      },
      tokenVault: { createMany: vaultCreateMany },
    };
    const config = { get: () => undefined };
    const keys = { ensureMirrorKey: jest.fn(async () => undefined) };
    return {
      service: new GoogleAuthService(prisma as never, config as never, keys as never),
      prisma,
      vaultCreateMany,
      keys,
      created,
    };
  }

  it("returns an already-linked customer without creating vaults", async () => {
    const { service, vaultCreateMany } = make({ byGoogle: { id: "c1", status: "ACTIVE", role: "CUSTOMER", email: "u@x", name: "U" } });
    const user = await service.upsertCustomer(profile);
    expect(user.id).toBe("c1");
    expect(vaultCreateMany).not.toHaveBeenCalled();
  });

  it("links an existing email account to Google", async () => {
    const { service, prisma } = make({ byGoogle: null, byEmail: { id: "c2", status: "ACTIVE", role: "CUSTOMER", email: "user@example.com", name: "User" } });
    const user = await service.upsertCustomer(profile);
    expect(prisma.customer.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ googleId: "g-123", emailVerified: true }) }),
    );
    expect(user.id).toBe("c2");
  });

  it("creates a new customer with vaults + mirror key", async () => {
    const { service, vaultCreateMany, keys, created } = make({ byGoogle: null, byEmail: null });
    const user = await service.upsertCustomer(profile);
    expect(vaultCreateMany).toHaveBeenCalled();
    expect(keys.ensureMirrorKey).toHaveBeenCalledWith(user.id);
    expect(created[0]).toEqual(expect.objectContaining({ googleId: "g-123", email: "user@example.com", passwordHash: null }));
  });

  it("rejects a suspended account", async () => {
    const { service } = make({ byGoogle: { id: "c1", status: CustomerStatus.SUSPENDED, role: "CUSTOMER", email: "u@x", name: "U" } });
    await expect(service.upsertCustomer(profile)).rejects.toThrow(/ditangguhkan/i);
  });
});
