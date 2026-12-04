"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface RunRow {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  diffCount: number;
}

export default function AdminReconciliationPage() {
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.admin
      .reconciliation()
      .then(setRuns)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div>
      <div className="hero">
        <h1>Reconciliation</h1>
        <p>Perbandingan token PijarAI vs upstream per vault (job harian).</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Mulai</th>
              <th>Selesai</th>
              <th>Status</th>
              <th>Jumlah Diff</th>
            </tr>
          </thead>
          <tbody>
            {runs.length === 0 ? (
              <tr>
                <td colSpan={4} className="sub">
                  Belum ada run.
                </td>
              </tr>
            ) : (
              runs.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.startedAt).toLocaleString("id-ID")}</td>
                  <td>{r.finishedAt ? new Date(r.finishedAt).toLocaleString("id-ID") : "—"}</td>
                  <td>
                    <span className={`badge ${r.status === "COMPLETED" ? "ok" : "warn"}`}>{r.status}</span>
                  </td>
                  <td>{r.diffCount}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
