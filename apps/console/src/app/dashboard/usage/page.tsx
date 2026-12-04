"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";

interface UsageRow {
  id: string;
  model: string;
  tier: string;
  promptTokens: number;
  completionTokens: number;
  billedTokens: number;
  estimated: boolean;
  status: string;
  createdAt: string;
}

export default function UsagePage() {
  const [rows, setRows] = useState<UsageRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .usage(page)
      .then((r) => {
        setRows(r.items as UsageRow[]);
        setTotal(r.total);
      })
      .catch((e) => setError(e.message));
  }, [page]);

  const pageCount = Math.max(Math.ceil(total / 20), 1);

  return (
    <RequireAuth>
      <div className="hero">
        <h1>Usage</h1>
        <p>Riwayat pemakaian token per request.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Model</th>
              <th>Vault</th>
              <th>Prompt</th>
              <th>Completion</th>
              <th>Billed</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="sub">
                  Belum ada pemakaian.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.createdAt).toLocaleString("id-ID")}</td>
                  <td>
                    <code>{r.model}</code>
                  </td>
                  <td>{r.tier}</td>
                  <td>{r.promptTokens.toLocaleString("id-ID")}</td>
                  <td>{r.completionTokens.toLocaleString("id-ID")}</td>
                  <td>
                    {r.billedTokens.toLocaleString("id-ID")}
                    {r.estimated ? " (est)" : ""}
                  </td>
                  <td>
                    <span className={`badge ${r.status === "SETTLED" ? "ok" : "warn"}`}>{r.status}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>
          <button className="linklike" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            ← Sebelumnya
          </button>
          <span className="sub">
            Halaman {page} / {pageCount}
          </span>
          <button className="linklike" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
            Berikutnya →
          </button>
        </div>
      </div>
    </RequireAuth>
  );
}
