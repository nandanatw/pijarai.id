import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NineRouterClient } from "./client";

/**
 * Verifies transient-failure retry/backoff: busy/429/5xx are retried, while
 * client errors (402 insufficient balance, 400) fail fast without retrying.
 */
function makeClient(sequence: Array<{ status: number; body: string }>) {
  let call = 0;
  const fetchImpl = (async () => {
    const step = sequence[Math.min(call, sequence.length - 1)] ?? { status: 500, body: "no response" };
    call += 1;
    return new Response(step.body, { status: step.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const client = new NineRouterClient({
    baseUrl: "http://upstream.test",
    cliToken: "x",
    fetchImpl,
    maxRetries: 3,
    retryBaseDelayMs: 1,
  });
  return { client, calls: () => call };
}

describe("NineRouterClient retry", () => {
  it("retries the busy engine message then succeeds", async () => {
    const busy = JSON.stringify({ message: "wz_engine_busy" });
    const { client, calls } = makeClient([
      { status: 503, body: busy },
      { status: 200, body: JSON.stringify({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 1 } }) },
    ]);
    const result = await client.chat({ mirrorKey: "sk", request: { model: "m", messages: [] } });
    assert.equal(calls(), 2);
    assert.equal(result.usage?.promptTokens, 1);
  });

  it("retries 429 then gives up after maxRetries", async () => {
    const { client, calls } = makeClient([{ status: 429, body: "rate limited" }]);
    await assert.rejects(() => client.chat({ mirrorKey: "sk", request: { model: "m", messages: [] } }));
    // 1 initial + 3 retries = 4 attempts.
    assert.equal(calls(), 4);
  });

  it("does NOT retry a 402 insufficient-balance error", async () => {
    const { client, calls } = makeClient([{ status: 402, body: JSON.stringify({ error: "insufficient balance" }) }]);
    await assert.rejects(() => client.chat({ mirrorKey: "sk", request: { model: "m", messages: [] } }));
    assert.equal(calls(), 1);
  });

  it("does NOT retry a 400 bad request", async () => {
    const { client, calls } = makeClient([{ status: 400, body: "bad model" }]);
    await assert.rejects(() => client.chat({ mirrorKey: "sk", request: { model: "m", messages: [] } }));
    assert.equal(calls(), 1);
  });
});
