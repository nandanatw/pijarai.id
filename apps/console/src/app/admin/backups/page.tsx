"use client";

import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { api, downloadFile } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface BackupRow {
  name: string;
  sizeBytes: number;
  createdAt: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

export default function AdminBackupsPage() {
  const [items, setItems] = useState<BackupRow[]>([]);
  const [dir, setDir] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [running, setRunning] = useState(false);

  async function load() {
    setError("");
    try {
      const res = await api.admin.backups();
      setItems(res.items);
      setDir(res.dir);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function runBackup() {
    setError("");
    setNotice("");
    setRunning(true);
    try {
      await api.admin.runBackup();
      setNotice(t("adminBackups.queued"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  async function download(name: string) {
    setError("");
    setBusy(name);
    try {
      await downloadFile(`/admin/backups/${encodeURIComponent(name)}`, name);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("adminBackups.title")}
        subtitle={t("adminBackups.subtitle")}
        actions={
          <>
            <Button onClick={runBackup} disabled={running}>
              {running ? t("adminBackups.queueing") : t("adminBackups.runNow")}
            </Button>
            <Button variant="outline" onClick={load} disabled={busy !== ""}>
              <RefreshCw className="size-4" />
              {t("adminBackups.reload")}
            </Button>
          </>
        }
      />
      {error && <ErrorNote message={error} />}
      {notice && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success" role="status">
          {notice}
        </p>
      )}
      {dir && (
        <p className="text-sm text-muted-foreground">
          {t("adminBackups.dir")} <code className="text-xs">{dir}</code>
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminBackups.col.name")}</TableHead>
                <TableHead>{t("adminBackups.col.size")}</TableHead>
                <TableHead>{t("adminBackups.col.time")}</TableHead>
                <TableHead className="text-right">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState title={t("adminBackups.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                items.map((b) => (
                  <TableRow key={b.name}>
                    <TableCell>
                      <code className="text-xs">{b.name}</code>
                    </TableCell>
                    <TableCell className="tabular-nums">{formatBytes(b.sizeBytes)}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {b.createdAt ? new Date(b.createdAt).toLocaleString("id-ID") : t("common.none")}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => download(b.name)} disabled={busy === b.name}>
                        <Download className="size-4" />
                        {busy === b.name ? t("adminBackups.downloading") : t("adminBackups.download")}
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
