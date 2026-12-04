import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PasswordService } from "./password.service";

/**
 * Password reset/change must: hash tokens at rest, reject reused/expired tokens,
 * and revoke every refresh token after a successful reset or change.
 */
describe("PasswordService", () => {
  const hash = (t: string) => createHash("sha256").update(t).digest("hex");

  function makeService(overrides: {
    resetRecord?: Record<string, unknown> | null;
    customer?: Record<string, unknown> | null;
    verifyOk?: boolean;
  }) {
    const txCalls: unknown[] = [];
    const prisma = {
      passwordReset: {
        findUnique: jest.fn(async () => overrides.resetRecord ?? null),
        updateMany: jest.fn(async () => ({ count: 1 })),
        create: jest.fn(async () => ({})),
        update: jest.fn(async () => ({})),
      },
      customer: {
        findUnique: jest.fn(async () => overrides.customer ?? null),
        update: jest.fn(async () => ({})),
      },
      refreshToken: { updateMany: jest.fn(async () => ({ count: 1 })) },
      $transaction: jest.fn(async (ops: unknown[]) => {
        txCalls.push(ops);
        return ops;
      }),
    };
    const auth = {
      hashPassword: jest.fn(async (p: string) => `hash(${p})`),
      verifyPassword: jest.fn(async () => overrides.verifyOk ?? true),
    };
    const mail = { send: jest.fn(async () => true) };
    const config = { get: jest.fn(() => undefined) };
    return { service: new PasswordService(prisma as never, auth as never, mail as never, config as never), prisma, txCalls };
  }

  it("does not reveal whether the email exists", async () => {
    const { service, prisma } = makeService({ customer: null });
    const result = await service.requestReset("nobody@example.com");
    expect(result.sent).toBe(false);
    expect(prisma.passwordReset.create).not.toHaveBeenCalled();
  });

  it("rejects an unknown reset token", async () => {
    const { service } = makeService({ resetRecord: null });
    await expect(service.reset("bad", "newpassword123")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects an already-consumed token", async () => {
    const raw = "tok";
    const { service } = makeService({
      resetRecord: { id: "r1", customerId: "c1", tokenHash: hash(raw), consumedAt: new Date(), expiresAt: new Date(Date.now() + 1000) },
    });
    await expect(service.reset(raw, "newpassword123")).rejects.toThrow(/sudah digunakan/);
  });

  it("rejects an expired token", async () => {
    const raw = "tok";
    const { service } = makeService({
      resetRecord: { id: "r1", customerId: "c1", tokenHash: hash(raw), consumedAt: null, expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(service.reset(raw, "newpassword123")).rejects.toThrow(/kedaluwarsa/);
  });

  it("resets the password and revokes all sessions", async () => {
    const raw = "tok";
    const { service, prisma } = makeService({
      resetRecord: { id: "r1", customerId: "c1", tokenHash: hash(raw), consumedAt: null, expiresAt: new Date(Date.now() + 1000) },
    });
    const result = await service.reset(raw, "newpassword123");
    expect(result.ok).toBe(true);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { customerId: "c1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it("rejects a change with the wrong current password", async () => {
    const { service } = makeService({ customer: { id: "c1", passwordHash: "x" }, verifyOk: false });
    await expect(service.change("c1", "wrong", "newpassword123")).rejects.toThrow(/saat ini salah/);
  });

  it("changes the password and revokes sessions on success", async () => {
    const { service, prisma } = makeService({ customer: { id: "c1", passwordHash: "x" }, verifyOk: true });
    const result = await service.change("c1", "current123", "newpassword123");
    expect(result.ok).toBe(true);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
  });
});
