"use client";

import { useEffect, useState } from "react";
import { api, downloadFile } from "@/lib/api";

interface BackupRow {
  name: string;
  sizeBytes: number;
  createdAt: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

export default function AdminBackupsPage() {
  const [items, setItems] = useState<BackupRow[]>([]);
  const [dir, setDir] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [running, setRunning] = useState(false);

  async function load() {
    try {
      const res = await api.admin.backups();
      setItems(res.items);
      setDir(res.dir);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function runBackup() {
    setError("");
    setNotice("");
    setRunning(true);
    try {
      await api.admin.runBackup();
      setNotice("Backup dimasukkan ke antrean. Muat ulang tabel beberapa saat lagi.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  async function download(name: string) {
    setError("");
    setBusy(name);
    try {
      await downloadFile(`/admin/backups/${encodeURIComponent(name)}`, name);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div>
      <div className="hero">
        <h1>Backup Database</h1>
        <p>Dump harian PostgreSQL (job 02:00). Unduh untuk menyimpan salinan di luar server.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}
      {notice && <p style={{ color: "var(--ok)" }}>{notice}</p>}
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={runBackup} disabled={running}>
          {running ? "Mengantre…" : "Buat backup sekarang"}
        </button>
        <button onClick={load} disabled={busy !== ""}>
          Muat ulang
        </button>
      </div>
      {dir && <p className="sub">Direktori: <code>{dir}</code></p>}
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Nama</th>
              <th>Ukuran</th>
              <th>Waktu</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={4} className="sub">
                  Belum ada backup. Backup pertama dibuat pada job harian berikutnya.
                </td>
              </tr>
            ) : (
              items.map((b) => (
                <tr key={b.name}>
                  <td>
                    <code>{b.name}</code>
                  </td>
                  <td>{formatBytes(b.sizeBytes)}</td>
                  <td>{b.createdAt ? new Date(b.createdAt).toLocaleString("id-ID") : "—"}</td>
                  <td>
                    <button onClick={() => download(b.name)} disabled={busy === b.name}>
                      {busy === b.name ? "Mengunduh…" : "Unduh"}
                    </button>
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
