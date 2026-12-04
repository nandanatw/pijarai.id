import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aggregateByApiKey, mapUsageSnapshot, parseCompositeKey } from "./usage-mapper";

describe("usage-mapper", () => {
  it("parses the composite apiKey|model|provider key", () => {
    assert.deepEqual(parseCompositeKey("sk-abc|deepseek-v3|weizerouter-regular"), {
      apiKey: "sk-abc",
      model: "deepseek-v3",
      provider: "weizerouter-regular",
    });
  });

  it("aggregates by the apiKey segment, not the composite key", () => {
    const snapshot = mapUsageSnapshot(
      {
        byApiKey: {
          "sk-abc|deepseek-v3|regular": {
            requests: 2,
            promptTokens: 100,
            completionTokens: 50,
            cachedTokens: 5,
          },
          "sk-abc|claude-sonnet-4.5|premium": {
            requests: 1,
            promptTokens: 10,
            completionTokens: 20,
            cachedTokens: 0,
          },
          "sk-xyz|mimo-7b|regular": { requests: 3, promptTokens: 30, completionTokens: 30, cachedTokens: 0 },
        },
      },
      "all",
    );

    const byKey = aggregateByApiKey(snapshot);
    const abc = byKey.get("sk-abc");
    assert.ok(abc);
    assert.equal(abc.requests, 3);
    assert.equal(abc.promptTokens, 110);
    assert.equal(abc.completionTokens, 70);
    assert.equal(abc.cachedTokens, 5);

    const xyz = byKey.get("sk-xyz");
    assert.ok(xyz);
    assert.equal(xyz.requests, 3);
    assert.equal(xyz.promptTokens, 30);
  });

  it("computes totals from entries when the payload omits them", () => {
    const snapshot = mapUsageSnapshot(
      { byApiKey: { "k|m|p": { requests: 1, promptTokens: 5, completionTokens: 7 } } },
      "7d",
    );
    assert.equal(snapshot.totals.requests, 1);
    assert.equal(snapshot.totals.promptTokens, 5);
    assert.equal(snapshot.totals.completionTokens, 7);
  });
});
