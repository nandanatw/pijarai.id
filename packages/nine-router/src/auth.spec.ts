import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NineRouterAuth } from "./auth";

describe("live admin credentials", () => {
  it("uses environment auth until a saved password replaces it, then refreshes the session", async () => {
    let saved: string | undefined;
    const passwords: string[] = [];
    const auth = new NineRouterAuth({
      baseUrl: "http://router",
      cliToken: "env-token",
      resolveAdminPassword: async () => saved,
      fetchImpl: (async (_url: unknown, init?: RequestInit) => {
        passwords.push((JSON.parse(String(init?.body)) as { password: string }).password);
        return new Response("{}", { headers: { "set-cookie": `auth_token=session-${passwords.length}; HttpOnly` } });
      }) as typeof fetch,
    });
    assert.deepEqual(await auth.getAuthHeaders(), { "x-9r-cli-token": "env-token" });
    saved = "first-password";
    assert.deepEqual(await auth.getAuthHeaders(), { cookie: "auth_token=session-1" });
    assert.equal(auth.usesCliToken, false);
    await auth.getAuthHeaders();
    assert.equal(passwords.length, 1);
    saved = "second-password";
    assert.deepEqual(await auth.getAuthHeaders(), { cookie: "auth_token=session-2" });
    assert.deepEqual(passwords, ["first-password", "second-password"]);
  });

  it("does not leak response bodies in authentication errors", async () => {
    const auth = new NineRouterAuth({
      baseUrl: "http://router", adminPassword: "secret",
      fetchImpl: (async () => new Response("echo secret", { status: 401 })) as typeof fetch,
    });
    await assert.rejects(auth.getAuthHeaders(), { message: "9Router login failed (401)" });
  });

  it("does not cache an old login that completes after password rotation", async () => {
    let saved = "old";
    let finishOld!: (response: Response) => void;
    let startedOld!: () => void;
    const started = new Promise<void>((resolve) => { startedOld = resolve; });
    const auth = new NineRouterAuth({
      baseUrl: "http://router", resolveAdminPassword: async () => saved,
      fetchImpl: (async (_url: unknown, init?: RequestInit) => {
        const { password } = JSON.parse(String(init?.body)) as { password: string };
        if (password === "old") {
          startedOld();
          return new Promise<Response>((resolve) => { finishOld = resolve; });
        }
        return new Response("{}", { headers: { "set-cookie": "auth_token=new" } });
      }) as typeof fetch,
    });
    const first = auth.getAuthHeaders();
    await started;
    saved = "new";
    assert.deepEqual(await auth.getAuthHeaders(), { cookie: "auth_token=new" });
    finishOld(new Response("{}", { headers: { "set-cookie": "auth_token=old" } }));
    assert.deepEqual(await first, { cookie: "auth_token=new" });
    assert.deepEqual(await auth.getAuthHeaders(), { cookie: "auth_token=new" });
  });

  it("fails closed when saved credentials cannot be loaded", async () => {
    let called = false;
    const auth = new NineRouterAuth({
      baseUrl: "http://router", cliToken: "env-token",
      resolveAdminPassword: async () => { throw new Error("database unavailable"); },
      fetchImpl: (async () => { called = true; return new Response("{}"); }) as typeof fetch,
    });
    await assert.rejects(auth.getAuthHeaders(), /database unavailable/);
    assert.equal(called, false);
  });
});
