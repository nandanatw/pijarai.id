"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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
    api.admin
      .providerSettings()
      .then((value) => {
        if (!active) return;
        setSettings(value);
        setBaseUrl(value.baseUrl);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.admin.connectProvider(
        baseUrl.trim(),
        secret.trim() || undefined,
        routerAdminPassword || undefined,
      );
      setSecret("");
      setRouterAdminPassword("");
      if (result.errors.length) {
        setError(
          t("adminProviders.savedPartial", {
            errors: result.errors.map((item) => `${item.tier}: ${item.error}`).join(" "),
          }),
        );
      } else {
        setNotice(t("adminProviders.savedAll"));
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

  const statusText = settings
    ? registered
      ? t("adminProviders.statusRegistered")
      : settings.configured
        ? t("adminProviders.statusStored")
        : t("adminProviders.statusIncomplete")
    : t("adminProviders.statusLoading");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminProviders.title")} subtitle={t("adminProviders.subtitle")} />
      {error && <ErrorNote message={error} />}
      {notice && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success" role="status">
          {notice}
        </p>
      )}

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-base">{t("adminProviders.connectTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t("adminProviders.status")} {statusText}
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={connect} className="flex flex-col gap-4">
            {settings?.mixedBaseUrls && (
              <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning" role="alert">
                {t("adminProviders.mixedUrls")}
              </p>
            )}
            <div className="grid gap-2">
              <Label htmlFor="baseUrl">{t("adminProviders.baseUrl")}</Label>
              <Input
                id="baseUrl"
                type="url"
                required
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://weizerouter.com"
                disabled={busy}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="secret">{t("adminProviders.masterKey")}</Label>
              <Input
                id="secret"
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                required={!settings?.configured}
                autoComplete="new-password"
                disabled={busy}
                placeholder={
                  settings?.configured
                    ? t("adminProviders.masterKeyPlaceholderKeep")
                    : t("adminProviders.masterKeyPlaceholderNew")
                }
              />
              <p className="text-xs text-muted-foreground">{t("adminProviders.keyNote")}</p>
            </div>

            <details
              open={settings ? !settings.routerAdminConfigured : false}
              className="rounded-md border border-border p-3"
            >
              <summary className="cursor-pointer text-sm font-medium">
                {t("adminProviders.routerAdmin")}{" "}
                {settings?.routerAdminConfigured
                  ? t("adminProviders.routerAdminSaved")
                  : t("adminProviders.routerAdminNeeded")}
              </summary>
              <div className="mt-3 grid gap-2">
                <Label htmlFor="routerAdmin">{t("adminProviders.routerAdminLabel")}</Label>
                <Input
                  id="routerAdmin"
                  type="password"
                  autoComplete="new-password"
                  value={routerAdminPassword}
                  onChange={(e) => setRouterAdminPassword(e.target.value)}
                  disabled={busy}
                  placeholder={t("adminProviders.routerAdminPlaceholder")}
                />
                <p className="text-xs text-muted-foreground">{t("adminProviders.routerAdminNote")}</p>
              </div>
            </details>

            <Button
              type="submit"
              disabled={busy || !settings || !baseUrl.trim() || (!settings.configured && !secret.trim())}
            >
              {busy ? t("adminProviders.submitting") : t("adminProviders.submit")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("adminProviders.note")}</p>
            <Link href="/admin/models" className="text-sm text-primary hover:underline">
              {t("adminProviders.manageModels")}
            </Link>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
