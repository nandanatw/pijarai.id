"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";

interface InvoiceRow {
  id: string;
  number: string;
  label: string;
  tier: string;
  tokens: number;
  priceIdr: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

export default function InvoicesPage() {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .invoices()
      .then(setRows)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <RequireAuth>
      <div className="hero">
        <h1>Invoices</h1>
        <p>Riwayat tagihan top-up token Anda.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Nomor</th>
              <th>Paket</th>
              <th>Tier</th>
              <th>Token</th>
              <th>Jumlah</th>
              <th>Status</th>
              <th>Tanggal</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="sub">
                  Belum ada invoice.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <code>{r.number}</code>
                  </td>
                  <td>{r.label}</td>
                  <td>{r.tier}</td>
                  <td>{r.tokens.toLocaleString("id-ID")}</td>
                  <td>Rp{r.priceIdr.toLocaleString("id-ID")}</td>
                  <td>
                    <span className={`badge ${r.status === "PAID" ? "ok" : "warn"}`}>{r.status}</span>
                  </td>
                  <td>{new Date(r.createdAt).toLocaleDateString("id-ID")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </RequireAuth>
  );
}
