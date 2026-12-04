"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface AuditRow {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

export default function AdminAuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    api.admin
      .audit(page)
      .then((r) => {
        setRows(r.items);
        setTotal(r.total);
      })
      .catch((e) => setError(e.message));
  }, [page]);

  const pageCount = Math.max(Math.ceil(total / 50), 1);

  return (
    <div>
      <div className="hero">
        <h1>Audit Log</h1>
        <p>Jejak perubahan saldo, konfigurasi provider, dan status customer.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Aktor</th>
              <th>Aksi</th>
              <th>Entity</th>
              <th>Entity ID</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="sub">
                  Belum ada audit.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.createdAt).toLocaleString("id-ID")}</td>
                  <td>
                    {r.actorType}
                    {r.actorId ? `:${r.actorId.slice(-6)}` : ""}
                  </td>
                  <td>
                    <code>{r.action}</code>
                  </td>
                  <td>{r.entity}</td>
                  <td>{r.entityId ? r.entityId.slice(-8) : "—"}</td>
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
    </div>
  );
}
