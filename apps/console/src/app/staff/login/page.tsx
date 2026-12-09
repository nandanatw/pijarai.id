"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/brand-mark";

export default function StaffLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.staff.login(email, password);
      router.replace("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.retry"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-6 rounded-xl border border-border bg-card p-6 shadow-lg">
        <div className="space-y-3"><BrandMark href={null} /><div><h1 className="text-2xl font-semibold">{t("staff.login.title")}</h1><p className="text-sm text-muted-foreground">{t("staff.login.subtitle")}</p></div></div>
        <div className="space-y-2"><Label htmlFor="staff-email">{t("auth.field.email")}</Label><Input id="staff-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></div>
        <div className="space-y-2"><Label htmlFor="staff-password">{t("auth.field.password")}</Label><Input id="staff-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="w-full" disabled={busy}>{busy ? t("auth.submit.busy") : t("staff.login.submit")}</Button>
      </form>
    </main>
  );
}
