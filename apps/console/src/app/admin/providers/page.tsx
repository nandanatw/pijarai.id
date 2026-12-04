"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export default function AdminProvidersPage() {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof api.admin.providerSettings>> | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [routerAdminPassword, setRouterAdminPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api.admin.providerSettings().then((value) => {
      if (!active) return;
      setSettings(value);
      setBaseUrl(value.baseUrl);
    }).catch((e) => {
      if (active) setError((e as Error).message);
    });
    return () => { active = false; };
  }, []);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.admin.connectProvider(baseUrl.trim(), secret.trim() || undefined, routerAdminPassword || undefined);
      setSecret("");
      setRouterAdminPassword("");
      if (result.errors.length) {
        setError(`Konfigurasi tersimpan, tetapi belum semua tier terdaftar. ${result.errors.map((item) => `${item.tier}: ${item.error}`).join(" ")}`);
      } else {
        setNotice("Konfigurasi tersimpan dan kedua tier terdaftar di 9Router. Sinkronkan model di halaman Models.");
      }
      const value = await api.admin.providerSettings();
      setSettings(value);
      setBaseUrl(value.baseUrl);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const registered = settings?.tiers.every((tier) => tier.status.startsWith("registered:"));

  return (
    <div>
      <div className="hero">
        <h1>Provider Upstream</h1>
        <p>Satu Base URL dan master API key untuk model Regular dan Premium.</p>
      </div>
      {error && <p role="alert" style={{ color: "var(--err)" }}>{error}</p>}
      {notice && <p role="status" style={{ color: "var(--ok)" }}>{notice}</p>}
      <form className="card" onSubmit={connect} style={{ maxWidth: 640 }}>
        <h3>Koneksi WeizeRouter</h3>
        <p className="sub">
          Status: {settings ? registered ? "Terdaftar di 9Router" : settings.configured ? "Key tersimpan, belum semua tier terdaftar" : "Belum lengkap" : "Memuat konfigurasi..."}
        </p>
        {settings?.mixedBaseUrls && <p role="alert">Konfigurasi lama memiliki URL berbeda. Menyimpan akan memakai URL di bawah untuk kedua tier.</p>}
        <label style={{ display: "block", marginBottom: 12 }}>
          Base URL
          <input type="url" required value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://weizerouter.com" disabled={busy} style={{ width: "100%" }} />
        </label>
        <label style={{ display: "block", marginBottom: 12 }}>
          Master API Key
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)}
            required={!settings?.configured} autoComplete="new-password" disabled={busy}
            placeholder={settings?.configured ? "Kosongkan untuk mempertahankan key tersimpan" : "Masukkan master API key"}
            style={{ width: "100%" }} />
        </label>
        <p className="sub">Key baru digunakan untuk kedua tier dan disimpan terenkripsi. Key lama tidak ditampilkan. Kategori dan tarif tetap diatur per model.</p>
        <details open={settings ? !settings.routerAdminConfigured : false} style={{ marginBottom: 16 }}>
          <summary>Akses Admin 9Router {settings?.routerAdminConfigured ? "(tersimpan)" : "(perlu diisi)"}</summary>
          <label style={{ display: "block", marginTop: 12 }}>
            Password Admin 9Router
            <input type="password" autoComplete="new-password" value={routerAdminPassword}
              onChange={(e) => setRouterAdminPassword(e.target.value)} disabled={busy}
              placeholder="Kosongkan untuk mempertahankan password tersimpan" style={{ width: "100%" }} />
          </label>
          <p className="sub">Password dashboard 9Router, bukan password login PijarAI atau master API key. Disimpan terenkripsi dan langsung digunakan tanpa restart.</p>
        </details>
        <button type="submit" disabled={busy || !settings || !baseUrl.trim() || (!settings.configured && !secret.trim())}>
          {busy ? "Menghubungkan..." : "Simpan & Hubungkan"}
        </button>
        <p className="sub">Pendaftaran bukan tes inferensi. Koneksi yang sudah terdaftar dipakai kembali jika pengaturan tidak berubah.</p>
        <a href="/admin/models">Kelola dan sinkronkan model</a>
      </form>
    </div>
  );
}
