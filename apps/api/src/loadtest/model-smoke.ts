/**
 * Model smoke test.
 *
 * Sends one tiny non-streaming request per enabled model through the PijarAI
 * gateway and reports which models actually answer. 1577 catalog entries do NOT
 * mean 1577 working chat models, so this measures reality: per-model success,
 * failure status, and latency.
 *
 * Usage:
 *   API_BASE_URL=https://api.pijarai.id \
 *   API_KEY=pk_live_... \
 *   node dist/loadtest/model-smoke.js
 *
 * Options (env):
 *   CONCURRENCY=4       parallel requests
 *   RATE_PER_MIN=50     request pacing to stay under the gateway's per-key limit
 *   SAMPLE_PER_PROVIDER=0   test only N models per provider (0 = all)
 *   LIMIT=0             cap total models tested (0 = all)
 *   MODEL_FILTER=       substring match on model id
 *   PROMPT="ping"       test prompt
 *   MAX_TOKENS=8        tiny output to keep cost negligible
 *   TIMEOUT_MS=30000
 *
 * Needs a funded customer key with a provisioned mirror key. Failures are
 * expected for non-chat models (audio/image/embedding-only), which the report
 * surfaces rather than hides.
 *
 * If the first request returns 401 the script stops immediately: that means the
 * key is wrong/placeholder, not that the models are broken. 429s are retried
 * with backoff, and requests are paced so a normal run does not trip the limit.
 */

interface Model {
  id: string;
  owned_by: string;
}

interface Result {
  id: string;
  provider: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  error?: string;
}

const BASE = process.env.API_BASE_URL ?? "http://localhost:3001";
const KEY = process.env.API_KEY ?? "";
const CONCURRENCY = Math.max(1, Number(process.env.CONCURRENCY ?? 4));
const RATE_PER_MIN = Math.max(1, Number(process.env.RATE_PER_MIN ?? 50));
const SAMPLE_PER_PROVIDER = Number(process.env.SAMPLE_PER_PROVIDER ?? 0);
const LIMIT = Number(process.env.LIMIT ?? 0);
const FILTER = process.env.MODEL_FILTER ?? "";
const PROMPT = process.env.PROMPT ?? "Reply with the single word: ok";
const MAX_TOKENS = Number(process.env.MAX_TOKENS ?? 8);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 30_000);
/** Minimum spacing between request starts, derived from RATE_PER_MIN. */
const MIN_INTERVAL_MS = Math.ceil(60_000 / RATE_PER_MIN);
let aborted = false;
let lastStart = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Global pacing: ensures we never start requests faster than RATE_PER_MIN. */
async function pace(): Promise<void> {
  const wait = lastStart + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastStart = Date.now();
}

async function listModels(): Promise<Model[]> {
  const res = await fetch(`${BASE}/v1/models`);
  if (!res.ok) throw new Error(`GET /v1/models failed (${res.status})`);
  const payload = (await res.json()) as { data?: Model[] };
  let models = payload.data ?? [];
  if (FILTER) models = models.filter((m) => m.id.includes(FILTER));
  if (SAMPLE_PER_PROVIDER > 0) {
    const seen = new Map<string, number>();
    models = models.filter((m) => {
      const provider = m.owned_by ?? "";
      const n = seen.get(provider) ?? 0;
      if (n >= SAMPLE_PER_PROVIDER) return false;
      seen.set(provider, n + 1);
      return true;
    });
  }
  if (LIMIT > 0) models = models.slice(0, LIMIT);
  return models;
}

function providerOf(m: Model): string {
  return m.owned_by ?? "";
}

async function testOne(model: Model, attempt = 0): Promise<Result> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    await pace();
    const res = await fetch(`${BASE}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
      body: JSON.stringify({
        model: model.id,
        messages: [{ role: "user", content: PROMPT }],
        max_tokens: MAX_TOKENS,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (res.status === 401) {
      aborted = true;
      const text = await res.text().catch(() => "");
      return { id: model.id, provider: providerOf(model), ok: false, status: 401, latencyMs: Date.now() - started, error: parseError(text) };
    }
    if (res.status === 429 && attempt < 3) {
      clearTimeout(timer);
      await sleep(2000 * (attempt + 1));
      return testOne(model, attempt + 1);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { id: model.id, provider: providerOf(model), ok: false, status: res.status, latencyMs: Date.now() - started, error: parseError(text) };
    }
    await res.json().catch(() => null);
    return { id: model.id, provider: providerOf(model), ok: true, status: res.status, latencyMs: Date.now() - started };
  } catch (error) {
    return {
      id: model.id,
      provider: providerOf(model),
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseError(text: string): string {
  try {
    return (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? text.slice(0, 200);
  } catch {
    return text.slice(0, 200);
  }
}

async function main(): Promise<void> {
  if (!KEY) {
    console.error("API_KEY is required");
    process.exit(1);
  }
  const models = await listModels();
  console.log(`Model smoke test: ${models.length} models, concurrency ${CONCURRENCY}, target ${BASE}`);

  const results: Result[] = [];
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < models.length && !aborted) {
      const model = models[cursor++];
      if (!model) break;
      results.push(await testOne(model));
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const ok = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  const byStatus = failed.reduce<Record<string, number>>((acc, r) => {
    const key = r.status ? String(r.status) : "network";
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  console.log("─".repeat(50));
  if (aborted) {
    console.log("STOPPED: received 401 (Invalid API key). Set API_KEY to a real customer key.");
  }
  console.log(`tested   ${results.length}`);
  console.log(`ok       ${ok.length}`);
  console.log(`failed   ${failed.length}`);
  console.log(`success  ${((ok.length / Math.max(results.length, 1)) * 100).toFixed(1)}%`);
  console.log("failures by status:", byStatus);
  if (failed.length > 0) {
    console.log("failed models (first 25):");
    for (const r of failed.slice(0, 25)) {
      console.log(`  [${r.status || "net"}] ${r.id} — ${r.error ?? ""}`);
    }
  }
}

void main();

export {};
