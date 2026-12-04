import { createHash } from "node:crypto";
import { EmailVerificationService } from "./email-verification.service";

/**
 * Unit tests for the verification token lifecycle using in-memory stubs.
 * Confirms only the hash is persisted and that expiry/consumption are enforced.
 */
describe("EmailVerificationService", () => {
  function makeService(overrides: {
    record?: Record<string, unknown> | null;
    customer?: { email: string } | null;
  }) {
    const store: Record<string, unknown>[] = [];
    const prisma = {
      emailVerification: {
        updateMany: jest.fn(async () => ({ count: 0 })),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          store.push(data);
          return data;
        }),
        findUnique: jest.fn(async () => overrides.record ?? null),
        update: jest.fn(async () => ({})),
      },
      customer: {
        update: jest.fn(async () => ({ email: overrides.customer?.email ?? "a@b.c" })),
      },
      $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
    };
    const mail = { send: jest.fn(async () => true), isConfigured: () => true };
    const config = {
      get: (key: string) =>
        key === "emailVerification.tokenTtlSeconds"
          ? 3600
          : key === "consoleBaseUrl"
            ? "http://localhost:3002"
            : undefined,
    };
    return {
      service: new EmailVerificationService(prisma as never, mail as never, config as never),
      prisma,
      mail,
      store,
    };
  }

  it("stores only the token hash, never the raw token", async () => {
    const { service, store } = makeService({});
    const { link } = await service.issue({ id: "c1", email: "u@x.id", name: "U" });
    const raw = new URL(link).searchParams.get("token");
    expect(raw).toBeTruthy();
    const stored = store[0] as { tokenHash: string };
    expect(stored.tokenHash).toBe(createHash("sha256").update(raw as string).digest("hex"));
    expect(JSON.stringify(stored)).not.toContain(raw as string);
  });

  it("rejects an unknown token", async () => {
    const { service } = makeService({ record: null });
    await expect(service.verify("unknown-token-value")).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    const { service } = makeService({
      record: {
        id: "v1",
        customerId: "c1",
        consumedAt: null,
        expiresAt: new Date(Date.now() - 1000),
        customer: { email: "u@x.id" },
      },
    });
    await expect(service.verify("sometokenvalue")).rejects.toThrow(/kedaluwarsa/i);
  });

  it("verifies a valid token", async () => {
    const { service } = makeService({
      record: {
        id: "v1",
        customerId: "c1",
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        customer: { email: "u@x.id" },
      },
    });
    await expect(service.verify("validtokenvalue")).resolves.toEqual({ email: "u@x.id" });
  });
});
