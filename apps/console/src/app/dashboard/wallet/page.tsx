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
interface PackageRow {
  id: string;
  label: string;
  tier: string;
  tokens: number;
  priceIdr: number;
}

export default function WalletPage() {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    try {
      const [w, p] = await Promise.all([api.wallet(), api.packages()]);
      setBalances(w.balances);
      setPackages(p);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function buy(packageId: string) {
    setError("");
    setNotice("");
    try {
      const res = (await api.createDeposit(packageId)) as {
        qrString?: string;
        checkoutUrl?: string;
      };
      setNotice(
        res.checkoutUrl
          ? `Invoice dibuat. Buka: ${res.checkoutUrl}`
          : res.qrString
            ? "Invoice QRIS dibuat. Scan QR untuk membayar."
            : "Invoice dibuat.",
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <RequireAuth>
      <div className="hero">
        <h1>Wallet</h1>
        <p>Saldo token dua vault (Reguler &amp; Premium) — persis seperti upstream.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      {notice && <p style={{ color: "var(--ok)" }}>{notice}</p>}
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
      </div>
      <h2 style={{ marginTop: 32 }}>Paket Token</h2>
      <div className="grid">
        {packages.map((p) => (
          <div className="card" key={p.id}>
            <h3>{p.label}</h3>
            <div className="value">Rp{p.priceIdr.toLocaleString("id-ID")}</div>
            <div className="sub">
              {(p.tokens / 1_000_000).toLocaleString("id-ID")} juta token · {p.tier}
            </div>
            <button style={{ marginTop: 10 }} onClick={() => buy(p.id)}>
              Beli
            </button>
          </div>
        ))}
      </div>
    </RequireAuth>
  );
}
