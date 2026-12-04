"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface PackageRow {
  id: string;
  label: string;
  tier: string;
  tokens: number;
  priceIdr: number;
  active: boolean;
}

export default function AdminFinancePage() {
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [form, setForm] = useState({ tier: "REGULAR", tokens: "", priceIdr: "", label: "" });
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setPackages(await api.admin.packages());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function create() {
    try {
      await api.admin.createPackage({
        tier: form.tier,
        tokens: Number(form.tokens),
        priceIdr: Number(form.priceIdr),
        label: form.label,
      });
      setForm({ tier: "REGULAR", tokens: "", priceIdr: "", label: "" });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggle(p: PackageRow) {
    try {
      await api.admin.updatePackage(p.id, { active: !p.active });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <div className="hero">
        <h1>Finance</h1>
        <p>Kelola paket token. Penyesuaian saldo & refund dilakukan dari halaman Customers.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Tambah Paket</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value })}>
            <option value="REGULAR">REGULAR</option>
            <option value="PREMIUM">PREMIUM</option>
          </select>
          <input placeholder="Label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          <input placeholder="Token" value={form.tokens} onChange={(e) => setForm({ ...form, tokens: e.target.value })} />
          <input placeholder="Harga (Rp)" value={form.priceIdr} onChange={(e) => setForm({ ...form, priceIdr: e.target.value })} />
          <button onClick={create} disabled={!form.label || !form.tokens || !form.priceIdr}>
            Tambah
          </button>
        </div>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Label</th>
              <th>Tier</th>
              <th>Token</th>
              <th>Harga</th>
              <th>Margin/1M</th>
              <th>Aktif</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {packages.map((p) => {
              const refCost = p.tier === "PREMIUM" ? 29 : 25;
              const margin = p.priceIdr / (p.tokens / 1_000_000) - refCost;
              return (
                <tr key={p.id}>
                  <td>{p.label}</td>
                  <td>{p.tier}</td>
                  <td>{p.tokens.toLocaleString("id-ID")}</td>
                  <td>Rp{p.priceIdr.toLocaleString("id-ID")}</td>
                  <td>Rp{Math.round(margin).toLocaleString("id-ID")}</td>
                  <td>
                    <span className={`badge ${p.active ? "ok" : "warn"}`}>{p.active ? "aktif" : "nonaktif"}</span>
                  </td>
                  <td>
                    <button className="linklike" onClick={() => toggle(p)}>
                      {p.active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
