import { loadConfig } from "./configuration";

/**
 * Config must fail fast on missing secrets and reject unsafe upstream URLs
 * (SSRF defense-in-depth for admin/env-configured upstreams).
 */
describe("loadConfig", () => {
  const baseEnv = {
    DATABASE_URL: "postgresql://x",
    ENCRYPTION_KEY: "k".repeat(44),
    JWT_ACCESS_SECRET: "a",
    JWT_REFRESH_SECRET: "r",
  };

  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  function setEnv(extra: Record<string, string>) {
    process.env = { ...baseEnv, ...extra } as NodeJS.ProcessEnv;
  }

  it("loads with minimal required env", () => {
    setEnv({});
    const config = loadConfig();
    expect(config.databaseUrl).toBe("postgresql://x");
    expect(config.upstreamDriver).toBe("mock");
  });

  it("throws when a required secret is missing", () => {
    process.env = { DATABASE_URL: "postgresql://x" } as NodeJS.ProcessEnv;
    expect(() => loadConfig()).toThrow(/ENCRYPTION_KEY/);
  });

  it("rejects a non-http upstream URL", () => {
    setEnv({ WEIZEROUTER_BASE_URL: "file:///etc/passwd" });
    expect(() => loadConfig()).toThrow(/http\/https/);
  });

  it("rejects a cloud metadata host", () => {
    setEnv({ NINEROUTER_BASE_URL: "http://169.254.169.254/latest" });
    expect(() => loadConfig()).toThrow(/blocked metadata host/);
  });

  it("accepts a valid https upstream URL", () => {
    setEnv({ WEIZEROUTER_BASE_URL: "https://weizerouter.com" });
    expect(loadConfig().weizeRouter.baseUrl).toBe("https://weizerouter.com");
  });
});
