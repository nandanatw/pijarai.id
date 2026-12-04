"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";

function ResetInner() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Konfirmasi password tidak cocok.");
      return;
    }
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setOk(true);
      setTimeout(() => router.replace("/login"), 2000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="card">
        <h2>Atur Ulang Password</h2>
        <p style={{ color: "var(--err)" }}>Token reset tidak ditemukan.</p>
        <p style={{ marginTop: 16 }}>
          <a href="/forgot-password">Minta tautan baru</a>
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Atur Ulang Password</h2>
      {ok ? (
        <p style={{ color: "var(--ok)" }}>Password berhasil diubah. Mengalihkan ke halaman masuk…</p>
      ) : (
        <form onSubmit={submit}>
          <label style={{ display: "block", marginBottom: 10 }}>
            Password baru
            <input
              type="password"
              style={{ width: "100%" }}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
          </label>
          <label style={{ display: "block", marginBottom: 14 }}>
            Konfirmasi password
            <input
              type="password"
              style={{ width: "100%" }}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
            />
          </label>
          {error && <p style={{ color: "var(--err)" }}>{error}</p>}
          <button type="submit" disabled={busy} style={{ width: "100%" }}>
            {busy ? "Menyimpan…" : "Simpan password baru"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div style={{ maxWidth: 420, margin: "60px auto" }}>
      <Suspense fallback={<p className="sub">Memuat…</p>}>
        <ResetInner />
      </Suspense>
    </div>
  );
}
