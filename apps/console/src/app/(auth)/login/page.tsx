"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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
  const [notice, setNotice] = useState("");

  const isRegister = mode === "register";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setNeedsVerify(false);
    setBusy(true);
    try {
      if (isRegister) await api.register(email, name, password);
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
      setNotice(t("auth.resendSent"));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{isRegister ? t("auth.register.title") : t("auth.login.title")}</CardTitle>
        <CardDescription>
          {isRegister ? t("auth.register.subtitle") : t("auth.login.subtitle")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {isRegister && (
            <div className="grid gap-2">
              <Label htmlFor="name">{t("auth.field.name")}</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="email">{t("auth.field.email")}</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">{t("auth.field.password")}</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="on"
            />
          </div>

          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          {notice && <p className="text-sm text-success" role="status">{notice}</p>}
          {needsVerify && (
            <Button type="button" variant="link" className="h-auto justify-start p-0" onClick={resend}>
              {t("auth.resend")}
            </Button>
          )}

          <Button type="submit" disabled={busy} className="w-full">
            {busy ? t("auth.submit.busy") : isRegister ? t("auth.submit.register") : t("auth.submit.login")}
          </Button>
        </form>

        <div className="mt-4 flex flex-col gap-2 text-center text-sm text-muted-foreground">
          <p>
            {isRegister ? t("auth.haveAccount") : t("auth.noAccount")}{" "}
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={() => {
                setMode(isRegister ? "login" : "register");
                setError("");
                setNotice("");
              }}
            >
              {isRegister ? t("auth.submit.login") : t("auth.submit.register")}
            </Button>
          </p>
          {!isRegister && (
            <a href="/forgot-password" className="text-primary hover:underline">
              {t("auth.forgot")}
            </a>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
