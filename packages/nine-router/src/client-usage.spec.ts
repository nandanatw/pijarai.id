import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractUsage } from "./client";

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
