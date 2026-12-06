import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NineRouterClient } from "./client";

/**
 * `listModels` must use the real upstream catalog (WeizeRouter `/v1/models`)
 * when configured, mapping `product_tier` -> TokenTier and prefixing each id
 * with the tier's 9Router connection prefix (which is what the edge accepts).
 */
describe("NineRouterClient.listModels (catalog source)", () => {
  function stubFetch(payload: unknown, capture: { url?: string; auth?: string }) {
    return (async (url: string | URL | Request, init?: RequestInit) => {
      capture.url = String(url);
      capture.auth = String((init?.headers as Record<string, string>)?.authorization ?? "");
      return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
  }

  it("maps catalog ids, tiers, and tier prefixes", async () => {
    const capture: { url?: string; auth?: string } = {};
    const client = new NineRouterClient({
      baseUrl: "http://router:20128",
      fetchImpl: stubFetch(
        {
          object: "list",
          data: [
            { id: "wz/ministral-3-3b", owned_by: "weizerouter", product_tier: "regular", caps: { contextWindow: 32768, maxOutput: 4096 } },
            { id: "claude-opus-5", owned_by: "weizerouter", product_tier: "premium", multiplier: 15 },
            { id: "wz/kokoro-tts", owned_by: "weizerouter", product_tier: "audio" },
          ],
        },
        capture,
      ),
      catalog: async () => ({
        baseUrl: "https://weizerouter.web.id",
        apiKey: "wz_test",
        regularPrefix: "weizerouter-regular",
        premiumPrefix: "weizerouter-premium",
      }),
    });

    const models = await client.listModels();
    assert.equal(capture.url, "https://weizerouter.web.id/v1/models");
    assert.equal(capture.auth, "Bearer wz_test");

    const regular = models.find((m) => m.displayName === "wz/ministral-3-3b");
    assert.equal(regular?.id, "weizerouter-regular/wz/ministral-3-3b");
    assert.equal(regular?.tier, "REGULAR");
    assert.equal(regular?.contextWindow, 32768);
    // Regular models carry no multiplier upstream -> defaults to 1.
    assert.equal(regular?.multiplier, 1);

    const premium = models.find((m) => m.displayName === "claude-opus-5");
    assert.equal(premium?.id, "weizerouter-premium/claude-opus-5");
    assert.equal(premium?.tier, "PREMIUM");
    // The real upstream multiplier must be carried through (billing depends on it).
    assert.equal(premium?.multiplier, 15);

    // Audio-tier entries are not chat models; they must be skipped entirely so
    // they never appear as broken chat models in the catalog.
    const audio = models.find((m) => m.displayName === "wz/kokoro-tts");
    assert.equal(audio, undefined);
    assert.equal(models.length, 2);
  });

  it("falls back to 9Router /api/models when no catalog is configured", async () => {
    const capture: { url?: string } = {};
    const client = new NineRouterClient({
      baseUrl: "http://router:20128",
      cliToken: "env-token",
      fetchImpl: stubFetch(
        { models: [{ model: "qwen3.5-plus", provider: "alicode-intl", fullModel: "alicode-intl/qwen3.5-plus", name: "Qwen3.5 Plus" }] },
        capture,
      ),
    });
    const models = await client.listModels();
    assert.equal(capture.url, "http://router:20128/api/models");
    // Prefers fullModel so the routed id is unambiguous.
    assert.equal(models[0]?.id, "alicode-intl/qwen3.5-plus");
  });
});
