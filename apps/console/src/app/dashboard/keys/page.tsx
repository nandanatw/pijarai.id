"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";

interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  status: string;
  createdAt: string;
}

export default function KeysPage() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setKeys(await api.keys());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function create() {
    setError("");
    setCreated(null);
    try {
      const res = await api.createKey(name || "default");
      setCreated(res.key);
      setName("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function rotate(id: string) {
    try {
      const res = await api.rotateKey(id);
      setCreated(res.key);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function revoke(id: string) {
    try {
      await api.revokeKey(id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <RequireAuth>
      <div className="hero">
        <h1>API Keys</h1>
        <p>Key mentah hanya ditampilkan sekali saat dibuat atau dirotasi.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      {created && (
        <div className="card" style={{ borderColor: "var(--ok)" }}>
          <h3>Key baru — simpan sekarang</h3>
          <pre style={{ whiteSpace: "pre-wrap" }}>{created}</pre>
        </div>
      )}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <input placeholder="Nama key" value={name} onChange={(e) => setName(e.target.value)} />
          <button onClick={create}>Buat Key</button>
        </div>
      </div>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Nama</th>
              <th>Prefix</th>
              <th>Status</th>
              <th>Dibuat</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {keys.length === 0 ? (
              <tr>
                <td colSpan={5} className="sub">
                  Belum ada key.
                </td>
              </tr>
            ) : (
              keys.map((k) => (
                <tr key={k.id}>
                  <td>{k.name}</td>
                  <td>
                    <code>
                      {k.prefix}…{k.last4}
                    </code>
                  </td>
                  <td>
                    <span className={`badge ${k.status === "ACTIVE" ? "ok" : "warn"}`}>{k.status}</span>
                  </td>
                  <td>{new Date(k.createdAt).toLocaleDateString("id-ID")}</td>
                  <td style={{ display: "flex", gap: 6 }}>
                    <button className="linklike" onClick={() => rotate(k.id)}>
                      Rotasi
                    </button>
                    <button className="linklike" onClick={() => revoke(k.id)}>
                      Cabut
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </RequireAuth>
  );
}
