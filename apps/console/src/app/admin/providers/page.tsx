"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface ProviderRow {
  id: string;
  kind: string;
  tier: string | null;
  status: string;
  configured: boolean;
}

export default function AdminProvidersPage() {
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [kind, setKind] = useState("WEIZEROUTER_MASTER");
  const [tier, setTier] = useState("REGULAR");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    try {
      setProviders(await api.admin.providers());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function save() {
    setError("");
    setNotice("");
    try {
      await api.admin.upsertProvider(
        kind,
        secret,
        kind === "WEIZEROUTER_MASTER" ? tier : undefined,
      );
      setSecret("");
      setNotice("Master key disimpan (terenkripsi).");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function register() {
    setError("");
    setNotice("");
    try {
      const res = await api.admin.registerProviders();
      const ok = res.results.map((r) => r.tier).join(", ");
      const errs = res.errors.map((e) => `${e.tier}: ${e.error}`).join("; ");
      setNotice(`Terdaftar: ${ok || "—"}.${errs ? ` Gagal: ${errs}` : ""}`);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <div className="hero">
        <h1>Providers</h1>
        <p>Simpan master key WeizeRouter, lalu daftarkan ke 9Router sebagai node dua vault.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      {notice && <p style={{ color: "var(--ok)" }}>{notice}</p>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Simpan Master Key</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="WEIZEROUTER_MASTER">WEIZEROUTER_MASTER</option>
            <option value="NINEROUTER_ADMIN">NINEROUTER_ADMIN</option>
          </select>
          {kind === "WEIZEROUTER_MASTER" && (
            <select value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value="REGULAR">REGULAR</option>
              <option value="PREMIUM">PREMIUM</option>
            </select>
          )}
          <input
            type="password"
            placeholder="Secret / API key"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            style={{ flex: 1, minWidth: 240 }}
          />
          <button onClick={save} disabled={!secret}>
            Simpan
          </button>
          <button onClick={register}>Daftarkan ke 9Router</button>
        </div>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Kind</th>
              <th>Tier</th>
              <th>Status</th>
              <th>Terkonfigurasi</th>
            </tr>
          </thead>
          <tbody>
            {providers.length === 0 ? (
              <tr>
                <td colSpan={4} className="sub">
                  Belum ada konfigurasi.
                </td>
              </tr>
            ) : (
              providers.map((p) => (
                <tr key={p.id}>
                  <td>{p.kind}</td>
                  <td>{p.tier ?? "—"}</td>
                  <td>
                    <code>{p.status}</code>
                  </td>
                  <td>
                    <span className={`badge ${p.configured ? "ok" : "warn"}`}>
                      {p.configured ? "ya" : "belum"}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
