"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, RefreshCw, Trash2 } from "lucide-react";
import { api, type HealthStatus } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ModelRow {
  id: string;
  upstreamModelId: string;
  provider: string;
  displayName: string;
  tier: string;
  multiplier: number;
  enabled: boolean;
  disabledByAdmin: boolean;
}

function healthBadge(status: string): "success" | "warning" | "destructive" | "secondary" {
  if (status === "ok") return "success";
  if (status === "busy") return "warning";
  if (status === "no_key") return "secondary";
  return "destructive";
}

export default function AdminModelsPage() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [counts, setCounts] = useState({ total: 0, enabled: 0, disabled: 0, prunable: 0 });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function refresh() {
    setError("");
    try {
      const res = await api.admin.models();
      setModels(res.models);
      setCounts(res.counts);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
    // Resume live progress if a probe was started before this mount/reload.
    api.admin
      .modelHealthStatus()
      .then((status) => {
        setHealth(status);
        if (status.running) poll();
      })
      .catch(() => undefined);
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);

  // Poll the background probe while it is running.
  function poll() {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = setTimeout(async () => {
      try {
        const status = await api.admin.modelHealthStatus();
        setHealth(status);
        if (status.running) poll();
      } catch (e) {
        setError((e as Error).message);
      }
    }, 1000);
  }

  async function checkHealth() {
    setError("");
    setNotice("");
    try {
      const status = await api.admin.modelHealthStart();
      setHealth(status);
      if (status.running) poll();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function sync() {
    setNotice("");
    setSyncing(true);
    try {
      const res = await api.admin.syncModels();
      setNotice(t("adminModels.synced", { count: res.synced, disabled: res.disabled }));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }

  async function update(id: string, body: Record<string, unknown>) {
    try {
      await api.admin.updateModel(id, body);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(m: ModelRow) {
    if (!window.confirm(t("adminModels.deleteConfirm", { id: m.upstreamModelId }))) return;
    try {
      await api.admin.deleteModel(m.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function pruneDisabled() {
    if (!window.confirm(t("adminModels.pruneConfirm", { count: counts.prunable }))) return;
    try {
      const res = await api.admin.pruneDisabledModels();
      setNotice(t("adminModels.pruned", { count: res.deleted }));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("adminModels.title")}
        subtitle={t("adminModels.subtitle")}
        actions={
          <div className="flex gap-2">
            {counts.prunable > 0 && (
              <Button variant="outline" onClick={pruneDisabled}>
                <Trash2 className="size-4" />
                {t("adminModels.prune", { count: counts.prunable })}
              </Button>
            )}
            <Button variant="outline" onClick={checkHealth} disabled={health?.running}>
              <Activity className="size-4" />
              {health?.running ? t("adminModels.healthChecking") : t("adminModels.health")}
            </Button>
            <Button onClick={sync} disabled={syncing}>
              <RefreshCw className="size-4" />
              {t("adminModels.sync")}
            </Button>
          </div>
        }
      />
      {error && <ErrorNote message={error} />}
      {notice && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success" role="status">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap gap-4 text-sm">
        <span className="rounded-lg border border-border bg-secondary/40 px-3 py-1.5">
          {t("adminModels.countEnabled")}: <strong className="tabular-nums">{counts.enabled}</strong>
        </span>
        <span className="rounded-lg border border-border bg-secondary/40 px-3 py-1.5 text-muted-foreground">
          {t("adminModels.countDisabled")}: <strong className="tabular-nums">{counts.disabled}</strong>
        </span>
        <span className="rounded-lg border border-border bg-secondary/40 px-3 py-1.5 text-muted-foreground">
          {t("adminModels.countTotal")}: <strong className="tabular-nums">{counts.total}</strong>
        </span>
      </div>

      {health && (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                {t("adminModels.healthSummary", health.summary)}
              </p>
              <span className="text-xs text-muted-foreground">
                {health.running
                  ? `${t("adminModels.healthProgress")} ${health.completed}/${health.total}`
                  : health.error
                    ? t("adminModels.healthNoKey")
                    : `${health.completed}/${health.total}`}
              </span>
            </div>
            {health.total === 0 && !health.error ? (
              <p className="text-sm text-muted-foreground">{t("adminModels.healthEmpty")}</p>
            ) : health.results.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("adminModels.healthChecking")}</p>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("adminModels.col.modelId")}</TableHead>
                      <TableHead>{t("adminModels.col.tier")}</TableHead>
                      <TableHead>{t("adminModels.col.health")}</TableHead>
                      <TableHead>{t("adminModels.col.actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {health.results.map((r) => (
                      <TableRow key={r.upstreamModelId}>
                        <TableCell>
                          <code className="text-xs">{r.upstreamModelId}</code>
                        </TableCell>
                        <TableCell>{r.tier}</TableCell>
                        <TableCell>
                          <Badge variant={healthBadge(r.status)}>{r.status}</Badge>
                          {r.statusCode !== null && r.statusCode !== 200 && (
                            <span className="ml-1 text-xs text-muted-foreground">({r.statusCode})</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {r.detail ? r.detail.slice(0, 80) : `${r.latencyMs}ms`}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminModels.col.modelId")}</TableHead>
                <TableHead>{t("adminModels.col.name")}</TableHead>
                <TableHead>{t("adminModels.col.provider")}</TableHead>
                <TableHead>{t("adminModels.col.tier")}</TableHead>
                <TableHead>{t("adminModels.col.multiplier")}</TableHead>
                <TableHead>{t("adminModels.col.status")}</TableHead>
                <TableHead className="text-right">{t("adminModels.col.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {models.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyState />
                  </TableCell>
                </TableRow>
              ) : (
                models.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <code className="text-xs">{m.upstreamModelId}</code>
                    </TableCell>
                    <TableCell>{m.displayName}</TableCell>
                    <TableCell>{m.provider}</TableCell>
                    <TableCell>
                      <select
                        value={m.tier}
                        onChange={(e) => {
                          const next = e.target.value;
                          if (next === m.tier) return;
                          // Tier drives billing, so a misclick must not silently
                          // re-route charges. Confirm, and revert the control if
                          // the change is declined.
                          if (!window.confirm(t("adminModels.tierConfirm", { id: m.upstreamModelId, tier: next }))) {
                            e.target.value = m.tier;
                            return;
                          }
                          void update(m.id, { tier: next });
                        }}
                        className="h-8 rounded-md border border-border bg-secondary/60 px-2 text-sm"
                      >
                        <option value="REGULAR">REGULAR</option>
                        <option value="PREMIUM">PREMIUM</option>
                      </select>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        defaultValue={m.multiplier}
                        className="h-8 w-20"
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v !== m.multiplier) update(m.id, { multiplier: v });
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.enabled ? "success" : "warning"}>
                        {m.enabled ? t("common.active") : t("common.inactive")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => update(m.id, { enabled: !m.enabled })}>
                          {m.enabled ? t("adminModels.deactivate") : t("adminModels.activate")}
                        </Button>
                        {!m.enabled && (
                          <Button variant="ghost" size="sm" onClick={() => remove(m)} aria-label={t("adminModels.delete")}>
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
