"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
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

interface AuditRow {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

export default function AdminAuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    api.admin
      .audit(page)
      .then((r) => {
        setRows(r.items);
        setTotal(r.total);
      })
      .catch((e) => setError(e.message));
  }, [page]);

  const pageCount = Math.max(Math.ceil(total / 50), 1);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminAudit.title")} subtitle={t("adminAudit.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminAudit.col.time")}</TableHead>
                <TableHead>{t("adminAudit.col.actor")}</TableHead>
                <TableHead>{t("adminAudit.col.action")}</TableHead>
                <TableHead>{t("adminAudit.col.entity")}</TableHead>
                <TableHead>{t("adminAudit.col.entityId")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState title={t("adminAudit.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell>
                      {r.actorType}
                      {r.actorId ? `:${r.actorId.slice(-6)}` : ""}
                    </TableCell>
                    <TableCell>
                      <code className="text-xs">{r.action}</code>
                    </TableCell>
                    <TableCell>{r.entity}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {r.entityId ? r.entityId.slice(-8) : t("common.none")}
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
