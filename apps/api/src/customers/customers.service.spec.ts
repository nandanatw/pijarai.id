import { TokenTier } from "@pijarai/types";
import { ConflictException } from "@nestjs/common";
import { CustomersService } from "./customers.service";

/**
 * Admin-created customers must be provisioned verified (no verification email)
 * with both vaults and a best-effort mirror key, and must reject duplicate
 * emails exactly like self-registration.
 */
describe("CustomersService.registerByAdmin", () => {
  function makeService(overrides: { existingEmail?: boolean } = {}) {
    const customers: Array<{ id: string; email: string; name: string }> = [];
    const vaults: Array<{ customerId: string; tier: TokenTier }> = [];
    const prisma = {
      customer: {
        findUnique: jest.fn(async ({ where }: { where: { email: string } }) =>
          overrides.existingEmail && where.email === "dup@example.com"
            ? { id: "c-existing", email: where.email }
            : null,
        ),
        create: jest.fn(async ({ data }: { data: { email: string; name: string; role: string; status: string; emailVerified: boolean } }) => {
          const row = {
            id: `c_${customers.length + 1}`,
            email: data.email,
            name: data.name,
            role: data.role,
            status: data.status,
            emailVerified: data.emailVerified,
          };
          customers.push(row);
          return row;
        }),
      },
      tokenVault: {
        createMany: jest.fn(async ({ data }: { data: Array<{ customerId: string; tier: TokenTier }> }) => {
          vaults.push(...data);
          return { count: data.length };
        }),
      },
    };
    const auth = { hashPassword: jest.fn(async (p: string) => `hash(${p})`) };
    const keys = { ensureMirrorKey: jest.fn(async () => ({ nrKeyId: "nr1", key: "k" })) };
    const emailVerification = { issue: jest.fn() };
    const service = new CustomersService(
      prisma as never,
      auth as never,
      keys as never,
      emailVerification as never,
    );
    return { service, prisma, auth, keys, vaults };
  }

  it("creates a verified customer with both vaults and a mirror key", async () => {
    const { service, prisma, auth, keys, vaults } = makeService();
    const result = await service.registerByAdmin({
      email: " New@Example.com ",
      name: "New User",
      password: "password123",
    });
    expect(result.email).toBe("new@example.com");
    expect(result.emailVerified).toBe(true);
    expect(auth.hashPassword).toHaveBeenCalledWith("password123");
    expect(prisma.tokenVault.createMany).toHaveBeenCalledTimes(1);
    expect(vaults.map((v) => v.tier)).toEqual([TokenTier.REGULAR, TokenTier.PREMIUM]);
    expect(keys.ensureMirrorKey).toHaveBeenCalled();
  });

  it("rejects a duplicate email", async () => {
    const { service, prisma } = makeService({ existingEmail: true });
    await expect(
      service.registerByAdmin({ email: "dup@example.com", name: "Dup", password: "password123" }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.customer.create).not.toHaveBeenCalled();
  });
});
