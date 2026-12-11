import { NextResponse } from "next/server";

/**
 * Same-origin status proxy for the storefront.
 *
 * The storefront is served on the apex while the API lives on another origin
 * whose CORS allowlist only contains the dashboard. Rather than widening the
 * API's CORS surface, the console fetches the public endpoints server-side and
 * re-exposes a small, non-sensitive summary on its own origin.
 *
 * Only public data: readiness and the public model catalog. No customer data.
 */
export const dynamic = "force-dynamic";

const API_BASE = (process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");

interface ModelInfo {
  id: string;
  owned_by: string;
  pijarai?: { tier?: string; display_name?: string };
}

async function getJson<T>(path: string, timeoutMs = 5000): Promise<{ ok: boolean; latencyMs: number; body?: T }> {
  if (!API_BASE) return { ok: false, latencyMs: 0 };
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, { cache: "no-store", signal: controller.signal });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { ok: false, latencyMs };
    return { ok: true, latencyMs, body: (await res.json()) as T };
  } catch {
    return { ok: false, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const [health, models] = await Promise.all([
    getJson<unknown>("/health/ready"),
    getJson<{ data?: ModelInfo[] }>("/v1/models"),
  ]);

  const list = models.body?.data ?? [];
  const regular = list.filter((m) => m.pijarai?.tier === "REGULAR").length;
  const premium = list.filter((m) => m.pijarai?.tier === "PREMIUM").length;

  return NextResponse.json(
    {
      ok: health.ok,
      latencyMs: health.latencyMs,
      checkedAt: new Date().toISOString(),
      models: { total: list.length, regular, premium, providers: new Set(list.map((m) => m.owned_by)).size },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}