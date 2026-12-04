import { UnauthorizedException } from "@nestjs/common";
import { CustomerStatus } from "@pijarai/types";
import { RefreshTokenService } from "./refresh-token.service";

/**
 * Refresh rotation must refuse a suspended customer: otherwise a valid refresh
 * token keeps minting access tokens after an admin suspends the account.
 */
describe("RefreshTokenService.rotate status check", () => {
  function makeService(status: CustomerStatus) {
    const raw = "rt";
    const prisma = {
      refreshToken: {
        findUnique: jest.fn(async () => ({
          id: "t1",
          customerId: "c1",
          revokedAt: null,
          expiresAt: new Date(Date.now() + 100000),
        })),
        updateMany: jest.fn(async () => ({ count: 1 })),
        create: jest.fn(async () => ({})),
      },
      customer: {
        findUnique: jest.fn(async () => ({
          id: "c1",
          email: "a@b.c",
          name: "A",
          role: "CUSTOMER",
          status,
        })),
      },
    };
    const auth = { issueAccessToken: jest.fn(async () => "access") };
    const config = { get: jest.fn(() => 1000) };
    return { service: new RefreshTokenService(prisma as never, auth as never, config as never), raw };
  }

  it("rejects rotation for a suspended customer", async () => {
    const { service, raw } = makeService(CustomerStatus.SUSPENDED);
    await expect(service.rotate(raw)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("allows rotation for an active customer", async () => {
    const { service, raw } = makeService(CustomerStatus.ACTIVE);
    const result = await service.rotate(raw);
    expect(result.accessToken).toBe("access");
  });
});
