"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";

function VerifyInner() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"idle" | "ok" | "error">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setMessage("Token verifikasi tidak ditemukan.");
      return;
    }
    fetch(`${api.base}/auth/verify-email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (res.ok) {
          setState("ok");
          setMessage(`Email ${data.email} berhasil diverifikasi.`);
        } else {
          setState("error");
          setMessage(data.error?.message ?? "Verifikasi gagal.");
        }
      })
      .catch((e) => {
        setState("error");
        setMessage((e as Error).message);
      });
  }, [token]);

  return (
    <div className="card">
      <h2>Verifikasi Email</h2>
      {state === "idle" && <p className="sub">Memverifikasi…</p>}
      {state === "ok" && <p style={{ color: "var(--ok)" }}>{message}</p>}
      {state === "error" && <p style={{ color: "var(--err)" }}>{message}</p>}
      <p style={{ marginTop: 16 }}>
        <a href="/login">Ke halaman masuk</a>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div style={{ maxWidth: 480, margin: "60px auto", textAlign: "center" }}>
      <Suspense fallback={<p className="sub">Memuat…</p>}>
        <VerifyInner />
      </Suspense>
    </div>
  );
}
