"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [needsVerify, setNeedsVerify] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNeedsVerify(false);
    setBusy(true);
    try {
      if (mode === "register") {
        await api.register(email, name, password);
      }
      await login(email, password);
      router.replace("/dashboard");
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      if (/verifikasi/i.test(msg)) setNeedsVerify(true);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    try {
      await api.resendVerification(email);
      setError("Email verifikasi telah dikirim ulang. Periksa inbox Anda.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div style={{ maxWidth: 380, margin: "40px auto" }}>
      <div className="hero">
        <h1>{mode === "login" ? "Masuk" : "Daftar"}</h1>
        <p>PijarAI Console — Satu API, Banyak Kemungkinan.</p>
      </div>
      <form className="card" onSubmit={submit}>
        {mode === "register" && (
          <label style={{ display: "block", marginBottom: 10 }}>
            Nama
            <input
              style={{ width: "100%" }}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
        )}
        <label style={{ display: "block", marginBottom: 10 }}>
          Email
          <input
            type="email"
            style={{ width: "100%" }}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label style={{ display: "block", marginBottom: 14 }}>
          Password
          <input
            type="password"
            style={{ width: "100%" }}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
          />
        </label>
        {error && <p style={{ color: "var(--err)" }}>{error}</p>}
        {needsVerify && (
          <p>
            <button type="button" className="linklike" onClick={resend}>
              Kirim ulang email verifikasi
            </button>
          </p>
        )}
        <button type="submit" disabled={busy} style={{ width: "100%" }}>
          {busy ? "Memproses…" : mode === "login" ? "Masuk" : "Daftar"}
        </button>
        <p className="sub" style={{ marginTop: 12, textAlign: "center" }}>
          {mode === "login" ? "Belum punya akun?" : "Sudah punya akun?"}{" "}
          <button
            type="button"
            className="linklike"
            onClick={() => setMode(mode === "login" ? "register" : "login")}
          >
            {mode === "login" ? "Daftar" : "Masuk"}
          </button>
        </p>
        {mode === "login" && (
          <p className="sub" style={{ marginTop: 4, textAlign: "center" }}>
            <a href="/forgot-password">Lupa password?</a>
          </p>
        )}
      </form>
    </div>
  );
}
