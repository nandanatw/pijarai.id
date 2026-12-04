import { TokenTier } from "@pijarai/types";
import { ProviderRegistrationService } from "./provider-registration.service";

/**
 * Verifies the register flow: it must require a master key, create a provider
 * node + connection, and persist the resulting ids without leaking the key.
 */
describe("ProviderRegistrationService", () => {
  const crypto = {
    encrypt: (v: string) => `enc(${v})`,
    decrypt: (v: string) => v.replace(/^enc\(|\)$/g, ""),
  };

  function makeService(config: Record<string, unknown> | null, upstreamOverrides = {}) {
    const updates: Record<string, unknown>[] = [];
    const creates: Record<string, unknown>[] = [];
    const prisma = {
      providerConfig: {
        findFirst: jest.fn(async () => config),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          updates.push(data);
          return data;
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          creates.push(data);
          return data;
        }),
      },
    };
    const upstream = {
      createProviderNode: jest.fn(async () => ({
        id: "node-1",
        name: "n",
        prefix: "p",
        baseUrl: "b",
        type: "openai-compatible",
      })),
      createProviderConnection: jest.fn(async () => ({ id: "conn-1", name: "c" })),
      ...upstreamOverrides,
    };
    return {
      service: new ProviderRegistrationService(prisma as never, crypto as never, upstream as never),
      prisma,
      upstream,
      updates,
      creates,
    };
  }

  it("registers a tier from a stored master key", async () => {
    const { service, upstream, updates } = makeService({
      id: "cfg1",
      valueCiphertext: "enc(sk-master)",
    });
    const result = await service.registerTier(TokenTier.REGULAR);
    expect(result.nodeId).toBe("node-1");
    expect(result.connectionId).toBe("conn-1");
    expect(upstream.createProviderConnection).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "sk-master" }),
    );
    expect(String(updates[0]?.status)).toContain("registered:node-1:conn-1");
  });

  it("fails when no master key is configured", async () => {
    const { service } = makeService(null);
    await expect(service.registerTier(TokenTier.PREMIUM)).rejects.toThrow(/belum diset/i);
  });

  it("registerAll reports per-tier partial failures", async () => {
    const { service } = makeService(null);
    const result = await service.registerAll();
    expect(result.results).toHaveLength(0);
    expect(result.errors).toHaveLength(2);
  });

  it("does not persist the plaintext key", async () => {
    const { service, creates } = makeService(null);
    await service.registerTier(TokenTier.PREMIUM, "sk-secret");
    const created = creates[0] as { valueCiphertext: string };
    expect(created.valueCiphertext).toBe("enc(sk-secret)");
    expect(created.valueCiphertext).not.toBe("sk-secret");
  });
});
