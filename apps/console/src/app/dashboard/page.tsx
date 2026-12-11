"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";

interface Balance {
  tier: string;
  balanceTokens: number;
  activeHolds: number;
  availableTokens: number;
}

export default function DashboardPage() {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [totals, setTotals] = useState<{ requests?: number; billedTokens?: number } | null>(null);
  const [error, setError] = useState("");

  function load() {
    setError("");
    api.wallet().then((r) => setBalances(r.balances)).catch((e) => setError(e.message));
    api
      .usageOverview()
      .then((r) => setTotals(r.totals as { requests?: number; billedTokens?: number }))
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("dashboard.title")} subtitle={t("dashboard.subtitle")} />
      {error && <ErrorNote message={error} onRetry={load} />}
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="mb-4 text-lg font-semibold">{t("journey.start")}</h2>
        <ol className="grid gap-3 sm:grid-cols-3">
          {(["wallet", "keys", "playground"] as const).map((step, index) => <li key={step}>
            <Link className="block rounded-md border border-border p-3 hover:border-brand" href={`/dashboard/${step}`}>
              <span className="mr-2 font-mono text-brand">0{index + 1}</span>{t(`journey.${step}`)}
            </Link>
          </li>)}
        </ol>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {balances.length > 0 && (
          <StatCard
            label={t("dashboard.vault", { tier: "" }).trim()}
            value={balances[0]!.balanceTokens.toLocaleString("id-ID")}
            sub={t("dashboard.availableHolds", {
              available: balances[0]!.availableTokens.toLocaleString("id-ID"),
              holds: balances[0]!.activeHolds.toLocaleString("id-ID"),
            })}
          />
        )}
        <StatCard
          label={t("dashboard.totalRequests")}
          value={totals?.requests?.toLocaleString("id-ID") ?? "—"}
          sub={t("dashboard.last30d")}
        />
        <StatCard
          label={t("dashboard.billedTokens")}
          value={totals?.billedTokens?.toLocaleString("id-ID") ?? "—"}
          sub={t("dashboard.last30d")}
        />
      </div>
    </div>
  );
}
