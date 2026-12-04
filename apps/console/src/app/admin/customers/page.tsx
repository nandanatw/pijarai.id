"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface CustomerRow {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  createdAt: string;
  balances: Array<{ tier: string; balanceTokens: number }>;
}

interface Detail {
  id: string;
  email: string;
  name: string;
  status: string;
  emailVerified: boolean;
  balances: Array<{ tier: string; balanceTokens: number }>;
  apiKeys: Array<{ id: string; prefix: string; last4: string; name: string; status: string }>;
  hasMirrorKey: boolean;
}

export default function AdminCustomersPage() {
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [refund, setRefund] = useState({ tier: "REGULAR", tokens: "", reason: "" });
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const res = await api.admin.customers(q, status);
      setRows(res.items);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function open(id: string) {
    try {
      setDetail(await api.admin.customer(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggleStatus(row: CustomerRow) {
    const next = row.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      await api.admin.setCustomerStatus(row.id, next);
      await refresh();
      if (detail?.id === row.id) await open(row.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(row: CustomerRow) {
    if (!window.confirm(`Hapus customer ${row.email}? Tindakan ini permanen.`)) return;
    try {
      await api.admin.deleteCustomer(row.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function doRefund() {
    if (!detail) return;
    setBusy(true);
    try {
      await api.admin.refund(detail.id, refund.tier, Number(refund.tokens), refund.reason);
      setRefund({ tier: "REGULAR", tokens: "", reason: "" });
      await open(detail.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function provisionKey() {
    if (!detail) return;
    setBusy(true);
    try {
      await api.admin.provisionMirrorKey(detail.id);
      await open(detail.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="hero">
        <h1>Customers</h1>
        <p>Kelola akun customer: status, saldo, dan refund.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            placeholder="Cari email/nama…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ flex: 1, minWidth: 200 }}
          />
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Semua status</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
          <button onClick={refresh}>Cari</button>
        </div>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Email</th>
              <th>Nama</th>
              <th>Status</th>
              <th>Reguler</th>
              <th>Premium</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="sub">
                  Tidak ada customer.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.email}</td>
                  <td>{r.name}</td>
                  <td>
                    <span className={`badge ${r.status === "ACTIVE" ? "ok" : "warn"}`}>{r.status}</span>
                  </td>
                  <td>
                    {(r.balances.find((b) => b.tier === "REGULAR")?.balanceTokens ?? 0).toLocaleString("id-ID")}
                  </td>
                  <td>
                    {(r.balances.find((b) => b.tier === "PREMIUM")?.balanceTokens ?? 0).toLocaleString("id-ID")}
                  </td>
                  <td className="row-actions">
                    <button className="linklike" onClick={() => open(r.id)}>
                      Detail
                    </button>
                    <button className="linklike" onClick={() => toggleStatus(r)}>
                      {r.status === "ACTIVE" ? "Suspend" : "Aktifkan"}
                    </button>
                    <button className="linklike" onClick={() => remove(r)}>
                      Hapus
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {detail && (
        <div className="dialog-backdrop" onClick={() => setDetail(null)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>{detail.name}</h3>
            <p className="sub">
              {detail.email} · {detail.status} · {detail.emailVerified ? "email terverifikasi" : "email belum verifikasi"}
            </p>
            <p className="sub">
              Mirror key: {detail.hasMirrorKey ? "ada" : "belum"}
              {!detail.hasMirrorKey && (
                <>
                  {" "}
                  <button className="linklike" onClick={provisionKey} disabled={busy}>
                    Provision sekarang
                  </button>
                </>
              )}
            </p>
            <div className="grid" style={{ marginTop: 12 }}>
              {detail.balances.map((b) => (
                <div className="card" key={b.tier}>
                  <h3>{b.tier}</h3>
                  <div className="value">{b.balanceTokens.toLocaleString("id-ID")}</div>
                </div>
              ))}
            </div>

            <h4 style={{ marginTop: 16 }}>Refund / Kredit</h4>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <select value={refund.tier} onChange={(e) => setRefund({ ...refund, tier: e.target.value })}>
                <option value="REGULAR">REGULAR</option>
                <option value="PREMIUM">PREMIUM</option>
              </select>
              <input
                placeholder="token"
                value={refund.tokens}
                onChange={(e) => setRefund({ ...refund, tokens: e.target.value })}
              />
            </div>
            <input
              placeholder="Alasan"
              value={refund.reason}
              onChange={(e) => setRefund({ ...refund, reason: e.target.value })}
              style={{ width: "100%", marginBottom: 8 }}
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={doRefund} disabled={busy || !refund.tokens || !refund.reason}>
                Kredit ke vault
              </button>
              <button className="linklike" onClick={() => setDetail(null)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
