"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface Overview {
  customers: { total: number; active: number };
  revenue: { paidDeposits: number; grossIdr: number };
  models: { enabled: number };
  usage: { requests: number; billedTokens: number; promptTokens: number; completionTokens: number };
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.admin
      .overview()
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div>
      <div className="hero">
        <h1>Overview</h1>
        <p>Ringkasan platform: customer, pendapatan, model, dan pemakaian (30 hari).</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      <div className="grid">
        <div className="card">
          <h3>Customers</h3>
          <div className="value">{data?.customers.total.toLocaleString("id-ID") ?? "—"}</div>
          <div className="sub">{data?.customers.active ?? "—"} aktif</div>
        </div>
        <div className="card">
          <h3>Pendapatan</h3>
          <div className="value">
            Rp{(data?.revenue.grossIdr ?? 0).toLocaleString("id-ID")}
          </div>
          <div className="sub">{data?.revenue.paidDeposits ?? 0} deposit lunas</div>
        </div>
        <div className="card">
          <h3>Model Aktif</h3>
          <div className="value">{data?.models.enabled ?? "—"}</div>
          <div className="sub">tersedia untuk customer</div>
        </div>
        <div className="card">
          <h3>Request (30h)</h3>
          <div className="value">{data?.usage.requests.toLocaleString("id-ID") ?? "—"}</div>
          <div className="sub">{(data?.usage.billedTokens ?? 0).toLocaleString("id-ID")} token terpakai</div>
        </div>
      </div>
    </div>
  );
}
