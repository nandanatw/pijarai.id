"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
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

interface UsageRow {
  id: string;
  model: string;
  tier: string;
  promptTokens: number;
  completionTokens: number;
  billedTokens: number;
  estimated: boolean;
  status: string;
  createdAt: string;
}

interface DayRow {
  date: string;
  billedTokens: number;
  requests: number;
  regular: number;
  premium: number;
}

/** Lightweight inline bar chart (no external chart dependency). */
function DailyChart({ data }: { data: DayRow[] }) {
  const max = Math.max(1, ...data.map((d) => d.billedTokens));
  return (
    <div className="flex h-40 items-end gap-1">
      {data.map((d) => {
        const h = Math.round((d.billedTokens / max) * 100);
        return (
          <div
            key={d.date}
            className="group relative flex-1"
            title={`${d.date}: ${d.billedTokens.toLocaleString("id-ID")} token · ${d.requests} req`}
          >
            <div
              className="w-full rounded-sm bg-primary/70 transition-colors group-hover:bg-primary"
              style={{ height: `${Math.max(h, 2)}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}

export default function UsagePage() {
  const [rows, setRows] = useState<UsageRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [daily, setDaily] = useState<DayRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .usage(page)
      .then((r) => {
        setRows(r.items as UsageRow[]);
        setTotal(r.total);
      })
      .catch((e) => setError(e.message));
  }, [page]);

  useEffect(() => {
    api
      .usageDaily(30)
      .then(setDaily)
      .catch(() => undefined);
  }, []);

  const pageCount = Math.max(Math.ceil(total / 20), 1);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("usage.title")}
        subtitle={t("usage.subtitle")}
        actions={
          <a
            href={api.usageExportUrl()}
            className="inline-flex h-8 items-center rounded-md border border-border px-3 text-sm hover:bg-secondary/60"
          >
            {t("usage.export")}
          </a>
        }
      />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardContent className="pt-6">
          <p className="mb-3 text-sm font-medium">{t("usage.chartTitle")}</p>
          {daily.some((d) => d.billedTokens > 0) ? (
            <DailyChart data={daily} />
          ) : (
            <EmptyState title={t("usage.chartEmpty")} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("usage.col.time")}</TableHead>
                <TableHead>{t("usage.col.model")}</TableHead>
                <TableHead>{t("usage.col.vault")}</TableHead>
                <TableHead>{t("usage.col.prompt")}</TableHead>
                <TableHead>{t("usage.col.completion")}</TableHead>
                <TableHead>{t("usage.col.billed")}</TableHead>
                <TableHead>{t("usage.col.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyState title={t("usage.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell>
                      <code className="text-xs">{r.model}</code>
                    </TableCell>
                    <TableCell>{r.tier}</TableCell>
                    <TableCell className="tabular-nums">{r.promptTokens.toLocaleString("id-ID")}</TableCell>
                    <TableCell className="tabular-nums">{r.completionTokens.toLocaleString("id-ID")}</TableCell>
                    <TableCell className="tabular-nums">
                      {r.billedTokens.toLocaleString("id-ID")}
                      {r.estimated ? t("usage.estimated") : ""}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.status === "SETTLED" ? "success" : "warning"}>{r.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          {t("common.prev")}
        </Button>
        <span className="text-sm text-muted-foreground">
          {t("common.pageOf", { page, total: pageCount })}
        </span>
        <Button variant="ghost" size="sm" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
          {t("common.next")}
        </Button>
      </div>
    </div>
  );
}
