"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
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
}

export default function AdminModelsPage() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncing, setSyncing] = useState(false);

  async function refresh() {
    setError("");
    try {
      setModels(await api.admin.models());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function sync() {
    setNotice("");
    setSyncing(true);
    try {
      const res = await api.admin.syncModels();
      setNotice(t("adminModels.synced", { count: res.synced }));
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

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("adminModels.title")}
        subtitle={t("adminModels.subtitle")}
        actions={
          <Button onClick={sync} disabled={syncing}>
            <RefreshCw className="size-4" />
            {t("adminModels.sync")}
          </Button>
        }
      />
      {error && <ErrorNote message={error} />}
      {notice && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success" role="status">
          {notice}
        </p>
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
                        onChange={(e) => update(m.id, { tier: e.target.value })}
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
                      <Button variant="ghost" size="sm" onClick={() => update(m.id, { enabled: !m.enabled })}>
                        {m.enabled ? t("adminModels.deactivate") : t("adminModels.activate")}
                      </Button>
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
