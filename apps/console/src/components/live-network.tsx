"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const POLL_MS = 15_000;
const SAMPLES = 40;

interface Snapshot {
  at: number;
  ok: boolean;
  latencyMs: number;
}

interface LivePayload {
  ok: boolean;
  latencyMs: number;
  checkedAt: string;
  models: { total: number; regular: number; premium: number; providers: number };
}

/**
 * Live API status for the storefront.
 *
 * Reads a same-origin proxy (`/api/live`) so the browser never hits the API
 * origin directly; the API's CORS allowlist stays scoped to the dashboard.
 * Only public data is shown — readiness and the public model catalog — never
 * customer balances, spend, or request volume.
 */
export function LiveNetwork() {
  const [samples, setSamples] = useState<Snapshot[]>([]);
  const [stats, setStats] = useState<LivePayload["models"] | null>(null);
  const [checking, setChecking] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const probe = useCallback(async () => {
    const started = Date.now();
    try {
      const res = await fetch("/api/live", { cache: "no-store" });
      const body = (await res.json()) as LivePayload;
      setSamples((prev) => [
        ...prev.slice(-(SAMPLES - 1)),
        { at: Date.now(), ok: Boolean(body.ok), latencyMs: body.latencyMs ?? Date.now() - started },
      ]);
      setStats(body.models ?? null);
    } catch {
      setSamples((prev) => [
        ...prev.slice(-(SAMPLES - 1)),
        { at: Date.now(), ok: false, latencyMs: Date.now() - started },
      ]);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(media.matches);
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    void probe();
    // Reduced motion: a single honest reading instead of a polling loop.
    if (reducedMotion) return;
    const loop = () => {
      timer.current = setTimeout(async () => {
        await probe();
        loop();
      }, POLL_MS);
    };
    loop();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [probe, reducedMotion]);

  const latest = samples[samples.length - 1];
  const healthy = samples.length > 0 && samples.every((s) => s.ok);
  const uptime = samples.length === 0 ? 0 : Math.round((samples.filter((s) => s.ok).length / samples.length) * 100);
  const peak = Math.max(1, ...samples.map((s) => s.latencyMs));

  const statusLabel = checking ? "Memeriksa…" : latest?.ok ? "Operasional" : "Gangguan";

  return (
    <section
      aria-label="Status jaringan PijarAI"
      className="w-full rounded-2xl border border-border bg-card/60 p-5 shadow-sm backdrop-blur"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className={`size-2.5 rounded-full ${checking ? "bg-warning" : healthy ? "bg-success" : "bg-destructive"}`}
          />
          <span className="text-sm font-medium text-foreground" role="status">
            {statusLabel}
          </span>
        </div>
        <span className="font-mono text-xs text-muted-foreground">{latest ? `${latest.latencyMs} ms` : "—"}</span>
      </div>

      <p className="mt-1 text-xs text-muted-foreground">
        Uptime sesi ini {samples.length ? `${uptime}%` : "—"} · {samples.length}/{SAMPLES} sampel
      </p>

      <div
        className="mt-4 flex h-16 items-end gap-[2px]"
        role="img"
        aria-label={`Grafik latensi ${samples.length} sampel terakhir`}
      >
        {Array.from({ length: SAMPLES }).map((_, index) => {
          const sample = samples[samples.length - SAMPLES + index];
          const height = sample ? Math.max(8, Math.round((sample.latencyMs / peak) * 100)) : 4;
          return (
            <span
              key={index}
              className={`flex-1 rounded-sm ${!sample ? "bg-border/40" : sample.ok ? "bg-brand/70" : "bg-destructive/70"}`}
              style={{ height: `${height}%` }}
            />
          );
        })}
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-border pt-4">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Model</dt>
          <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">{stats?.total || "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Tier</dt>
          <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">
            {stats ? `${stats.regular}/${stats.premium}` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Provider</dt>
          <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">{stats?.providers || "—"}</dd>
        </div>
      </dl>

      <p className="mt-3 text-[11px] text-muted-foreground">
        Data publik, diperbarui tiap {POLL_MS / 1000} detik. Tidak menampilkan data pelanggan.
        {reducedMotion ? " Mode hemat gerak aktif." : ""}
      </p>
    </section>
  );
}