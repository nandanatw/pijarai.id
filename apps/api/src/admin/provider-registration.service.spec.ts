import { TokenTier } from "@pijarai/types";
import { ProviderRegistrationService } from "./provider-registration.service";
import { NineRouterAuth } from "@pijarai/nine-router";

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
        // Return the same config for any tier query (legacy single-config shape).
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
      updateProviderConnectionKey: jest.fn(async () => true),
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
      valueCiphertext: "enc(sk-master)", tier: TokenTier.REGULAR,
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

  it("uses the saved URL without duplicating /v1", async () => {
    const { service, upstream } = makeService({
      id: "cfg1", valueCiphertext: "enc(sk-master)", baseUrl: "https://upstream.example/v1/", tier: TokenTier.REGULAR,
    });
    await service.registerTier(TokenTier.REGULAR);
    expect(upstream.createProviderNode).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: "https://upstream.example/v1", prefix: "weizerouter-regular" }),
    );
  });

  it("reports partial registration without exposing upstream secrets", async () => {
    const { service, upstream } = makeService({ id: "cfg1", valueCiphertext: "enc(sk-secret)" });
    upstream.createProviderConnection.mockRejectedValueOnce(new Error("echo sk-secret"));
    const result = await service.registerAll();
    expect(result.results.map((r) => r.tier)).toEqual([TokenTier.PREMIUM]);
    expect(result.errors.map((r) => r.tier)).toEqual([TokenTier.REGULAR]);
    expect(JSON.stringify(result)).not.toContain("sk-secret");
  });

  it("reuses successful registration instead of creating duplicate connections", async () => {
    const { service, upstream } = makeService({
      id: "cfg1", valueCiphertext: "enc(sk-secret)",
      status: "registered:existing-node:existing-connection", baseUrl: "https://upstream.example",
    });
    const result = await service.registerAll(true);
    expect(result.results).toHaveLength(2);
    expect(result.errors).toHaveLength(0);
    expect(result.results[0]?.nodeId).toBe("existing-node");
    expect(upstream.createProviderNode).not.toHaveBeenCalled();
  });

  it("rotates the key on the existing connection when registerAll runs without reuse", async () => {
    const { service, upstream } = makeService({
      id: "cfg1", valueCiphertext: "enc(sk-new)", tier: TokenTier.REGULAR,
      status: "registered:existing-node:existing-connection", baseUrl: "https://upstream.example",
    });
    const result = await service.registerAll(false);
    expect(result.errors).toHaveLength(0);
    // REGULAR rotates in place: same node/connection, no new node created.
    const rotated = result.results.find((r) => r.tier === TokenTier.REGULAR);
    expect(rotated?.nodeId).toBe("existing-node");
    expect(rotated?.connectionId).toBe("existing-connection");
    expect(upstream.updateProviderConnectionKey).toHaveBeenCalledWith("existing-connection", "sk-new");
    expect(upstream.createProviderNode).not.toHaveBeenCalled();
  });

  it("recreates the node when the remote connection was deleted", async () => {
    const { service, upstream } = makeService({
      id: "cfg1", valueCiphertext: "enc(sk-new)", tier: TokenTier.REGULAR,
      status: "registered:existing-node:existing-connection", baseUrl: "https://upstream.example",
    });
    upstream.updateProviderConnectionKey.mockResolvedValue(false);
    const result = await service.registerAll(false);
    const regular = result.results.find((r) => r.tier === TokenTier.REGULAR);
    expect(regular?.nodeId).toBe("node-1");
    expect(upstream.createProviderNode).toHaveBeenCalled();
  });

  it("retries only the tier that was not registered", async () => {
    const { service, prisma, upstream } = makeService({
      id: "premium", valueCiphertext: "enc(sk-secret)", status: "configured",
    });
    prisma.providerConfig.findFirst.mockResolvedValueOnce({
      id: "regular", valueCiphertext: "enc(sk-secret)", status: "registered:node-r:conn-r",
    });
    const result = await service.registerAll(true);
    expect(result.results).toHaveLength(2);
    expect(upstream.createProviderNode).toHaveBeenCalledTimes(1);
    expect(upstream.createProviderNode).toHaveBeenCalledWith(expect.objectContaining({ prefix: "weizerouter-premium" }));
  });

  describe("single-key setup", () => {
    afterEach(() => jest.restoreAllMocks());
    function setup(rows: Array<{ tier: TokenTier; valueCiphertext: string; baseUrl?: string; status?: string }> = []) {
      const providerConfig = {
        findMany: jest.fn(async () => rows),
        findFirst: jest.fn(async (): Promise<{ id: string; valueCiphertext: string } | null> => null),
        updateMany: jest.fn(async () => ({ count: 1 })),
        create: jest.fn(async () => ({})),
        upsert: jest.fn(async () => ({})),
      };
      const prisma = {
        providerConfig,
        $transaction: jest.fn(async (run: (tx: { providerConfig: typeof providerConfig }) => Promise<void>) =>
          run({ providerConfig })),
      };
      const service = new ProviderRegistrationService(prisma as never, crypto as never, {} as never);
      const register = jest.spyOn(service, "registerAll").mockResolvedValue({ results: [], errors: [] });
      return { service, prisma, providerConfig, register };
    }

    it("encrypts one key for both tiers before registering", async () => {
      const { service, providerConfig, register, prisma } = setup();
      await service.connect({ baseUrl: "https://upstream.example/v1/", secret: "sk-shared" });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      for (const tier of [TokenTier.REGULAR, TokenTier.PREMIUM]) {
        expect(providerConfig.upsert).toHaveBeenCalledWith(expect.objectContaining({
          create: expect.objectContaining({ tier, valueCiphertext: "enc(sk-shared)", baseUrl: "https://upstream.example" }),
          update: expect.objectContaining({ valueCiphertext: "enc(sk-shared)", baseUrl: "https://upstream.example" }),
        }));
      }
      expect(register).toHaveBeenCalledTimes(1);
      expect(register).toHaveBeenCalledWith(false);
    });

    it("always re-registers remotely even when the URL and key are unchanged", async () => {
      const { service, providerConfig } = setup([TokenTier.REGULAR, TokenTier.PREMIUM].map((tier) => ({
        tier, valueCiphertext: "enc(sk-shared)", baseUrl: "https://upstream.example", status: "registered:node:conn",
      })));
      await service.connect({ baseUrl: "https://upstream.example/v1/", secret: "sk-shared" });
      // A stored key can have been revoked upstream; saving must re-verify.
      expect(providerConfig.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: { valueCiphertext: "enc(sk-shared)", baseUrl: "https://upstream.example", lastCheckedAt: null },
      }));
    });

    it("preserves distinct legacy keys when the key is blank", async () => {
      const { service, providerConfig } = setup([
        { tier: TokenTier.REGULAR, valueCiphertext: "enc(old-regular)" },
        { tier: TokenTier.PREMIUM, valueCiphertext: "enc(old-premium)" },
      ]);
      await service.connect({ baseUrl: "https://upstream.example" });
      expect(providerConfig.upsert).toHaveBeenNthCalledWith(1, expect.objectContaining({
        update: expect.objectContaining({ valueCiphertext: "enc(old-regular)" }),
      }));
      expect(providerConfig.upsert).toHaveBeenNthCalledWith(2, expect.objectContaining({
        update: expect.objectContaining({ valueCiphertext: "enc(old-premium)" }),
      }));
    });

    it("requires a key for incomplete configuration without writing", async () => {
      const { service, providerConfig, register } = setup();
      await expect(service.connect({ baseUrl: "https://upstream.example" })).rejects.toThrow(/master API key/);
      expect(providerConfig.upsert).not.toHaveBeenCalled();
      expect(register).not.toHaveBeenCalled();
    });

    it("saves router admin credentials encrypted with the provider setup", async () => {
      jest.spyOn(NineRouterAuth.prototype, "getSessionCookie").mockResolvedValue("auth_token=test");
      const { service, providerConfig } = setup();
      await service.connect({ baseUrl: "https://upstream.example", secret: "SI_SECRET_SECRET_MGRCJ6H5", routerAdminPassword: "router-password" });
      expect(providerConfig.create).toHaveBeenCalledWith({ data: {
        kind: "NINEROUTER_ADMIN", tier: null,
        valueCiphertext: "enc(router-password)", status: "configured",
      } });
    });

    it("updates existing router credentials and preserves them when omitted", async () => {
      jest.spyOn(NineRouterAuth.prototype, "getSessionCookie").mockResolvedValue("auth_token=test");
      const { service, providerConfig } = setup();
      providerConfig.findFirst.mockResolvedValue({ id: "router", valueCiphertext: "enc(old)" });
      await service.connect({ baseUrl: "https://upstream.example", secret: "SI_SECRET_SECRET_VXWGDAPQ", routerAdminPassword: "SI_SECRET_PASSWORD_8RDCUG4K" });
      expect(providerConfig.updateMany).toHaveBeenCalledWith({
        where: { kind: "NINEROUTER_ADMIN", tier: null },
        data: { valueCiphertext: "enc(SI_SECRET_PASSWORD_8RDCUG4K)", status: "configured" },
      });
      providerConfig.updateMany.mockClear();
      await service.connect({ baseUrl: "https://upstream.example", secret: "SI_SECRET_SECRET_VXWGDAPQ" });
      expect(providerConfig.updateMany).not.toHaveBeenCalled();
    });

    it("does not overwrite working settings when router login fails", async () => {
      jest.spyOn(NineRouterAuth.prototype, "getSessionCookie").mockRejectedValue(new Error("echo secret"));
      const { service, prisma } = setup();
      await expect(service.connect({ baseUrl: "https://upstream.example", secret: "SI_SECRET_SECRET_M9ED2XU7", routerAdminPassword: "SI_SECRET_PASSWORD_KNTQY6F8" }))
        .rejects.toThrow("Konfigurasi belum diubah");
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each(["not-a-url", "ftp://example.com", "https://user:secret@example.com", "https://example.com?key=secret", "http://169.254.169.254"])(
      "rejects invalid base URL %s before saving", async (url) => {
        const { service, prisma } = setup();
        await expect(service.connect({ baseUrl: url, secret: "SI_SECRET_SECRET_XWN4M22G" })).rejects.toThrow();
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it("does not register when persistence fails", async () => {
      const { service, prisma, register } = setup();
      prisma.$transaction.mockRejectedValueOnce(new Error("write failed"));
      await expect(service.connect({ baseUrl: "https://upstream.example", secret: "SI_SECRET_SECRET_CW8VBF5R" })).rejects.toThrow("write failed");
      expect(register).not.toHaveBeenCalled();
    });

    it("returns settings without revealing stored secrets", async () => {
      const { service } = setup([
        { tier: TokenTier.REGULAR, valueCiphertext: "enc(sk-secret)" },
        { tier: TokenTier.PREMIUM, valueCiphertext: "enc(sk-secret)" },
      ]);
      const settings = await service.settings();
      expect(settings.configured).toBe(true);
      expect(settings.tiers).toHaveLength(2);
      expect(JSON.stringify(settings)).not.toContain("sk-secret");
      expect(JSON.stringify(settings)).not.toContain("valueCiphertext");
    });
  });
});
