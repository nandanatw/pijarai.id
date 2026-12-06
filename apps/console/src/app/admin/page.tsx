"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";

interface Overview {
  customers: { total: number; active: number };
  revenue: { paidDeposits: number; grossIdr: number };
  models: { enabled: number };
  usage: { requests: number; billedTokens: number; promptTokens: number; completionTokens: number };
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  function load() {
    setError("");
    api.admin
      .overview()
      .then(setData)
      .catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminOverview.title")} subtitle={t("adminOverview.subtitle")} />
      {error && <ErrorNote message={error} onRetry={load} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("adminOverview.customers")}
          value={data?.customers.total.toLocaleString("id-ID") ?? "—"}
          sub={data ? t("adminOverview.customersActive", { count: data.customers.active }) : undefined}
        />
        <StatCard
          label={t("adminOverview.revenue")}
          value={`Rp${(data?.revenue.grossIdr ?? 0).toLocaleString("id-ID")}`}
          sub={data ? t("adminOverview.paidDeposits", { count: data.revenue.paidDeposits }) : undefined}
        />
        <StatCard
          label={t("adminOverview.modelsEnabled")}
          value={data?.models.enabled ?? "—"}
          sub={t("adminOverview.modelsAvailable")}
        />
        <StatCard
          label={t("adminOverview.requests")}
          value={data?.usage.requests.toLocaleString("id-ID") ?? "—"}
          sub={data ? t("adminOverview.tokensUsed", { count: data.usage.billedTokens.toLocaleString("id-ID") }) : undefined}
        />
      </div>
    </div>
  );
}
