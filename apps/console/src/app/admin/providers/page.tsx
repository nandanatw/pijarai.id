"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ProviderConfig {
  id: string;
  kind: string;
  tier: string | null;
  status: string;
  configured: boolean;
}

export default function AdminProvidersPage() {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof api.admin.providerSettings>> | null>(null);
  const [configs, setConfigs] = useState<ProviderConfig[]>([]);
  const [health, setHealth] = useState<{ ok: boolean; detail?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [regularSecret, setRegularSecret] = useState("");
  const [premiumSecret, setPremiumSecret] = useState("");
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
    api.admin
      .providers()
      .then((value) => {
        if (active) setConfigs(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function checkHealth() {
    setChecking(true);
    setHealth(null);
    try {
      setHealth(await api.admin.providerHealth());
    } catch {
      setHealth({ ok: false });
    } finally {
      setChecking(false);
    }
  }

  async function removeConfig(config: ProviderConfig) {
    const label = config.tier ? `${config.kind}:${config.tier}` : config.kind;
    if (!window.confirm(t("adminProviders.deleteConfirm", { kind: config.kind, tier: config.tier ? ` ${config.tier}` : "" }))) return;
    try {
      await api.admin.deleteProvider(config.id);
      setConfigs((prev) => prev.filter((c) => c.id !== config.id));
      setNotice(`${label} ${t("common.deleted")}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.admin.connectProvider({
        baseUrl: baseUrl.trim(),
        regularSecret: regularSecret.trim() || undefined,
        premiumSecret: premiumSecret.trim() || undefined,
        routerAdminPassword: routerAdminPassword || undefined,
      });
      setRegularSecret("");
      setPremiumSecret("");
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
              <Label htmlFor="regularSecret">{t("adminProviders.regularKey")}</Label>
              <Input
                id="regularSecret"
                type="password"
                value={regularSecret}
                onChange={(e) => setRegularSecret(e.target.value)}
                autoComplete="new-password"
                disabled={busy}
                placeholder={
                  settings?.tiers.find((t) => t.tier === "REGULAR")?.keyHint
                    ? `${t("adminProviders.masterKeyPlaceholderKeep")} (${settings.tiers.find((t) => t.tier === "REGULAR")?.keyHint})`
                    : t("adminProviders.masterKeyPlaceholderNew")
                }
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="premiumSecret">{t("adminProviders.premiumKey")}</Label>
              <Input
                id="premiumSecret"
                type="password"
                value={premiumSecret}
                onChange={(e) => setPremiumSecret(e.target.value)}
                autoComplete="new-password"
                disabled={busy}
                placeholder={
                  settings?.tiers.find((t) => t.tier === "PREMIUM")?.keyHint
                    ? `${t("adminProviders.masterKeyPlaceholderKeep")} (${settings.tiers.find((t) => t.tier === "PREMIUM")?.keyHint})`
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
              disabled={busy || !settings || !baseUrl.trim() || (!settings.configured && !regularSecret.trim() && !premiumSecret.trim())}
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

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-base">{t("adminProviders.listTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Button variant="outline" onClick={checkHealth} disabled={checking}>
              <Activity className="size-4" />
              {checking ? t("adminProviders.healthChecking") : t("adminProviders.healthCheck")}
            </Button>
            {health && (
              <Badge variant={health.ok ? "success" : "destructive"}>
                {health.ok ? t("adminProviders.healthUp") : t("adminProviders.healthDown")}
              </Badge>
            )}
          </div>

          {configs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("adminProviders.listEmpty")}</p>
          ) : (
            <div className="flex flex-col gap-2">
              {configs.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-md border border-border bg-secondary/40 px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <code className="text-xs">{c.kind}</code>
                    {c.tier && <Badge variant="secondary">{c.tier}</Badge>}
                    <span className="text-muted-foreground">{c.status}</span>
                    <Badge variant={c.configured ? "success" : "warning"}>
                      {c.configured ? t("common.active") : t("common.inactive")}
                    </Badge>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => removeConfig(c)}>
                    <Trash2 className="size-4 text-destructive" />
                    {t("adminProviders.delete")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
