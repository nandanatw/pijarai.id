import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractUsage, NineRouterClient } from "./client";

describe("extractUsage", () => {
  it("reads OpenAI prompt/completion token fields", () => {
    const usage = extractUsage(
      JSON.stringify({ usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }),
    );
    assert.deepEqual(usage, { promptTokens: 10, completionTokens: 5, cachedTokens: 0, totalTokens: 15 });
  });

  it("maps Anthropic input/output tokens so those surfaces are not billed zero", () => {
    const usage = extractUsage(
      JSON.stringify({ usage: { input_tokens: 12, output_tokens: 8 } }),
    );
    assert.equal(usage?.promptTokens, 12);
    assert.equal(usage?.completionTokens, 8);
    assert.equal(usage?.totalTokens, 20);
  });

  it("maps Responses-API input/output tokens and cached details", () => {
    const usage = extractUsage(
      JSON.stringify({
        usage: { input_tokens: 30, output_tokens: 4, input_tokens_details: { cached_tokens: 7 } },
      }),
    );
    assert.equal(usage?.promptTokens, 30);
    assert.equal(usage?.completionTokens, 4);
    assert.equal(usage?.cachedTokens, 7);
  });

  it("returns null when no usage is present", () => {
    assert.equal(extractUsage(JSON.stringify({ choices: [] })), null);
  });

  it("returns null on malformed JSON", () => {
    assert.equal(extractUsage("not json"), null);
  });
});

describe("NineRouter chat usage boundary", () => {
  function client(body: string, streaming = false) {
    return new NineRouterClient({
      baseUrl: "http://router", maxRetries: 0, usageBufferTokens: 2000,
      fetchImpl: (async () => new Response(body, { headers: {
        "content-type": streaming ? "text/event-stream" : "application/json",
      } })) as typeof fetch,
    });
  }
  const request = { model: "weizerouter-regular/wz/test", messages: [{ role: "user" as const, content: "hi" }] };

  it("removes the proven router response padding before nonstream billing", async () => {
    const result = await client(JSON.stringify({ usage: { prompt_tokens: 4191, completion_tokens: 576, total_tokens: 4767 } }))
      .chat({ mirrorKey: "test", request });
    assert.equal(result.usage?.promptTokens, 2191);
    assert.equal(result.usage?.totalTokens, 2767);
    assert.equal((result.body as { usage: { prompt_tokens: number } }).usage.prompt_tokens, 2191);
  });

  it("normalizes padded finish chunks but does not subtract from usage-only chunks", async () => {
    const finish = { choices: [{ finish_reason: "stop", delta: {} }], usage: { prompt_tokens: 4191, completion_tokens: 576, total_tokens: 4767 } };
    const usageOnly = { choices: [], usage: { prompt_tokens: 2191, completion_tokens: 576, total_tokens: 2767 } };
    const chunks = [];
    for await (const c of client(`data: ${JSON.stringify(finish)}\n\ndata: ${JSON.stringify(usageOnly)}\n\ndata: [DONE]\n\n`, true).streamChat({ mirrorKey: "test", request })) chunks.push(c);
    assert.equal(chunks[0]?.usage?.promptTokens, 2191);
    assert.equal(chunks[1]?.usage?.promptTokens, 2191);
    assert.equal(JSON.parse(chunks[0]!.data).usage.total_tokens, 2767);
  });

  it("does not subtract uncertain estimated padding and retains provenance", async () => {
    const result = await client(JSON.stringify({ usage: { prompt_tokens: 2040, completion_tokens: 12, total_tokens: 2052, estimated: true } }))
      .chat({ mirrorKey: "test", request });
    assert.equal(result.usage?.promptTokens, 2040);
    assert.equal((result.usage as { estimated?: boolean })?.estimated, true);
  });

  it("preserves clearly unpadded usage rather than silently billing zero", async () => {
    const result = await client(JSON.stringify({ usage: { prompt_tokens: 10, completion_tokens: 5 } })).chat({ mirrorKey: "test", request });
    assert.equal(result.usage?.promptTokens, 10);
  });

  it("captures a final usage event even without a trailing newline", async () => {
    const tail = { choices: [], usage: { prompt_tokens: 2191, completion_tokens: 576, total_tokens: 2767 } };
    const chunks = [];
    for await (const c of client(`data: ${JSON.stringify(tail)}`, true).streamChat({ mirrorKey: "test", request })) chunks.push(c);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0]?.usage?.totalTokens, 2767);
  });

  it("does not normalize other deployments unless explicitly configured", async () => {
    const raw = { usage: { prompt_tokens: 4191, completion_tokens: 576 } };
    const router = new NineRouterClient({ baseUrl: "http://router", fetchImpl: (async () => new Response(JSON.stringify(raw))) as typeof fetch });
    const result = await router.chat({ mirrorKey: "test", request });
    assert.equal(result.usage?.promptTokens, 4191);
  });
});
