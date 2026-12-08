"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [notice, setNotice] = useState("");

  const isRegister = mode === "register";

  useEffect(() => {
    if (searchParams.get("error") === "google") {
      setError(t("auth.google.failed"));
    }
  }, [searchParams]);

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

        <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          <span>{t("auth.or")}</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => {
            window.location.href = api.googleAuthUrl();
          }}
        >
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38z"
            />
          </svg>
          {t("auth.google.button")}
        </Button>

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

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("common.loading")}</p>}>
      <LoginForm />
    </Suspense>
  );
}
