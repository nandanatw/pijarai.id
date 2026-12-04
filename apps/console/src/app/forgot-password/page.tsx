"use client";

import { useState } from "react";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.forgotPassword(email);
      // Always show success: we must not reveal whether the email exists.
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ maxWidth: 380, margin: "40px auto" }}>
      <div className="hero">
        <h1>Lupa Password</h1>
        <p>Masukkan email akun Anda. Kami akan mengirim tautan untuk mengatur ulang password.</p>
      </div>
      <form className="card" onSubmit={submit}>
        {sent ? (
          <p>
            Jika email terdaftar, tautan reset telah dikirim. Periksa inbox (dan folder spam) Anda.
          </p>
        ) : (
          <>
            <label style={{ display: "block", marginBottom: 14 }}>
              Email
              <input
                type="email"
                style={{ width: "100%" }}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            {error && <p style={{ color: "var(--err)" }}>{error}</p>}
            <button type="submit" disabled={busy} style={{ width: "100%" }}>
              {busy ? "Mengirim…" : "Kirim tautan reset"}
            </button>
          </>
        )}
        <p className="sub" style={{ marginTop: 12, textAlign: "center" }}>
          <a href="/login">Kembali ke halaman masuk</a>
        </p>
      </form>
    </div>
  );
}
