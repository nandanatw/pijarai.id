"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface ModelRow {
  id: string;
  upstreamModelId: string;
  provider: string;
  displayName: string;
  tier: string;
  multiplier: number;
  enabled: boolean;
}

export default function AdminModelsPage() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    try {
      setModels(await api.admin.models());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function sync() {
    setNotice("");
    try {
      const res = await api.admin.syncModels();
      setNotice(`Sinkron selesai: ${res.synced} model.`);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function update(id: string, body: Record<string, unknown>) {
    try {
      await api.admin.updateModel(id, body);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <div className="hero">
        <h1>Models</h1>
        <p>Sinkron katalog dari upstream dan atur tier/multiplier/status.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      {notice && <p style={{ color: "var(--ok)" }}>{notice}</p>}
      <button style={{ marginBottom: 16 }} onClick={sync}>
        Sinkron dari Upstream
      </button>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Model ID</th>
              <th>Nama</th>
              <th>Provider</th>
              <th>Tier</th>
              <th>Multiplier</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {models.map((m) => (
              <tr key={m.id}>
                <td>
                  <code>{m.upstreamModelId}</code>
                </td>
                <td>{m.displayName}</td>
                <td>{m.provider}</td>
                <td>
                  <select
                    value={m.tier}
                    onChange={(e) => update(m.id, { tier: e.target.value })}
                  >
                    <option value="REGULAR">REGULAR</option>
                    <option value="PREMIUM">PREMIUM</option>
                  </select>
                </td>
                <td>
                  <input
                    defaultValue={m.multiplier}
                    style={{ width: 70 }}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v !== m.multiplier) update(m.id, { multiplier: v });
                    }}
                  />
                </td>
                <td>
                  <span className={`badge ${m.enabled ? "ok" : "warn"}`}>{m.enabled ? "aktif" : "nonaktif"}</span>
                </td>
                <td>
                  <button className="linklike" onClick={() => update(m.id, { enabled: !m.enabled })}>
                    {m.enabled ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
