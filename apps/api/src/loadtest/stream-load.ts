/**
 * Streaming gateway load test.
 *
 * Fires N concurrent /v1/chat/completions streaming requests against a running
 * API and reports throughput, latency percentiles, error rate, and whether
 * every stream terminated with [DONE] (a leak/truncation signal).
 *
 * Usage:
 *   API_BASE_URL=http://localhost:3001 \
 *   API_KEY=pk_live_... \
 *   MODEL=mimo-7b \
 *   CONCURRENCY=50 REQUESTS=1000 \
 *   node dist/loadtest/stream-load.js
 *
 * Needs a customer with a funded vault and a provisioned mirror key. For CI/dev
 * against MockUpstream it validates the gateway's hold/settle path under load.
 */

interface Sample {
  ok: boolean;
  status: number;
  latencyMs: number;
  bytes: number;
  doneSeen: boolean;
  error?: string;
}

const BASE = process.env.API_BASE_URL ?? "http://localhost:3001";
const KEY = process.env.API_KEY ?? "";
const MODEL = process.env.MODEL ?? "mimo-7b";
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 50);
const REQUESTS = Number(process.env.REQUESTS ?? 500);
const PROMPT = process.env.PROMPT ?? "Write a short haiku about light.";

async function one(): Promise<Sample> {
  const started = Date.now();
  try {
    const res = await fetch(`${BASE}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "user", content: PROMPT }],
        stream: true,
        max_tokens: 128,
      }),
    });
    if (!res.ok || !res.body) {
      return { ok: false, status: res.status, latencyMs: Date.now() - started, bytes: 0, doneSeen: false };
    }
    const reader = res.body.getReader();
    let bytes = 0;
    let doneSeen = false;
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value?.byteLength ?? 0;
      const text = decoder.decode(value, { stream: true });
      if (text.includes("[DONE]")) doneSeen = true;
    }
    return { ok: true, status: res.status, latencyMs: Date.now() - started, bytes, doneSeen };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      bytes: 0,
      doneSeen: false,
      error: (error as Error).message,
    };
  }
}

function pct(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(Math.floor((p / 100) * sorted.length), sorted.length - 1);
  return sorted[idx] ?? 0;
}

async function main(): Promise<void> {
  if (!KEY) {
    console.error("API_KEY is required");
    process.exit(1);
  }
  console.log(
    `Load test: ${REQUESTS} requests, concurrency ${CONCURRENCY}, model ${MODEL}, target ${BASE}`,
  );

  const samples: Sample[] = [];
  let launched = 0;
  const startedAll = Date.now();

  async function worker(): Promise<void> {
    while (launched < REQUESTS) {
      launched += 1;
      samples.push(await one());
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const wallMs = Date.now() - startedAll;

  const ok = samples.filter((s) => s.ok);
  const failed = samples.filter((s) => !s.ok);
  const latencies = samples.map((s) => s.latencyMs);
  const truncated = ok.filter((s) => !s.doneSeen).length;

  console.log("─".repeat(50));
  console.log(`total            ${samples.length}`);
  console.log(`ok               ${ok.length}`);
  console.log(`failed           ${failed.length}`);
  console.log(`truncated(no DONE) ${truncated}`);
  console.log(`error rate       ${((failed.length / samples.length) * 100).toFixed(2)}%`);
  console.log(`throughput       ${(samples.length / (wallMs / 1000)).toFixed(2)} req/s`);
  console.log(`latency p50      ${pct(latencies, 50)} ms`);
  console.log(`latency p90      ${pct(latencies, 90)} ms`);
  console.log(`latency p99      ${pct(latencies, 99)} ms`);
  console.log(`total bytes      ${samples.reduce((a, s) => a + s.bytes, 0)}`);
  if (failed.length > 0) {
    const byStatus = failed.reduce<Record<string, number>>((acc, s) => {
      const key = s.status ? String(s.status) : s.error ?? "network";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    console.log("failures by status:", byStatus);
  }

  // Non-zero exit if anything failed or a stream did not terminate cleanly.
  process.exit(failed.length > 0 || truncated > 0 ? 2 : 0);
}

void main();

export {};
