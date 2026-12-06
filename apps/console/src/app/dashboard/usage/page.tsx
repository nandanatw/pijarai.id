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

export default function UsagePage() {
  const [rows, setRows] = useState<UsageRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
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

  const pageCount = Math.max(Math.ceil(total / 20), 1);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("usage.title")} subtitle={t("usage.subtitle")} />
      {error && <ErrorNote message={error} />}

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
