"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export default function AccountPage() {
  const { user, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 8) {
      setError(t("account.err.tooShort"));
      return;
    }
    if (newPassword !== confirm) {
      setError(t("account.err.mismatch"));
      return;
    }
    setBusy(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setNotice(t("account.ok.changed"));
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      // Password change revokes all sessions — force re-login.
      setTimeout(() => {
        void logout().finally(() => window.location.assign("/login"));
      }, 1500);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("account.title")} subtitle={t("account.subtitle")} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("account.profile")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{t("account.email")}</span>
            <span>{user?.email}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{t("account.name")}</span>
            <span>{user?.name}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{t("account.role")}</span>
            <Badge variant={user?.role === "ADMIN" ? "success" : "secondary"}>{user?.role}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("account.changePassword")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex max-w-md flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cur">{t("account.currentPassword")}</Label>
              <Input
                id="cur"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new">{t("account.newPassword")}</Label>
              <Input
                id="new"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="conf">{t("account.confirmPassword")}</Label>
              <Input
                id="conf"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </div>
            {error && <ErrorNote message={error} />}
            {notice && <p className="text-sm text-emerald-500">{notice}</p>}
            <div>
              <Button type="submit" disabled={busy || !currentPassword || !newPassword}>
                {busy ? t("account.saving") : t("account.save")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("account.revokesNote")}</p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
