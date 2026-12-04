"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";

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

  useEffect(() => {
    api.wallet().then((r) => setBalances(r.balances)).catch((e) => setError(e.message));
    api
      .usageOverview()
      .then((r) => setTotals(r.totals as { requests?: number; billedTokens?: number }))
      .catch(() => undefined);
  }, []);

  return (
    <RequireAuth>
      <div className="hero">
        <h1>Dashboard</h1>
        <p>Ringkasan saldo token dan pemakaian akun Anda.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      <div className="grid">
        {balances.map((b) => (
          <div className="card" key={b.tier}>
            <h3>Vault {b.tier}</h3>
            <div className="value">{b.balanceTokens.toLocaleString("id-ID")}</div>
            <div className="sub">
              tersedia {b.availableTokens.toLocaleString("id-ID")} · hold {b.activeHolds.toLocaleString("id-ID")}
            </div>
          </div>
        ))}
        <div className="card">
          <h3>Total Request</h3>
          <div className="value">{totals?.requests?.toLocaleString("id-ID") ?? "—"}</div>
          <div className="sub">30 hari terakhir</div>
        </div>
        <div className="card">
          <h3>Total Token Terpakai</h3>
          <div className="value">{totals?.billedTokens?.toLocaleString("id-ID") ?? "—"}</div>
          <div className="sub">30 hari terakhir</div>
        </div>
      </div>
    </RequireAuth>
  );
}
