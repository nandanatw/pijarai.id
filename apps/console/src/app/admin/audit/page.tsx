"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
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

interface AuditRow {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

interface Filters {
  actorId: string;
  action: string;
  entity: string;
  from: string;
  to: string;
}

const emptyFilters: Filters = { actorId: "", action: "", entity: "", from: "", to: "" };

/** Local midnight for a `yyyy-mm-dd` input value, not UTC midnight. */
function localDate(value: string): Date | undefined {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day);
}

export default function AdminAuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [applied, setApplied] = useState<Filters>(emptyFilters);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const from = localDate(applied.from);
      const toDay = localDate(applied.to);
      // `to` is an inclusive date: use the last millisecond of that local day.
      const to = toDay ? new Date(toDay.getTime() + 24 * 3600 * 1000 - 1) : undefined;
      const result = await api.admin.audit(page, {
        actorId: applied.actorId.trim() || undefined,
        action: applied.action.trim() || undefined,
        entity: applied.entity.trim() || undefined,
        from: from ? from.toISOString() : undefined,
        to: to ? to.toISOString() : undefined,
      });
      setRows(result.items);
      setTotal(result.total);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, applied]);

  useEffect(() => {
    void load();
  }, [load]);

  const pageCount = Math.max(Math.ceil(total / 50), 1);

  function apply(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setApplied(filters);
  }

  function reset() {
    setFilters(emptyFilters);
    setApplied(emptyFilters);
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminAudit.title")} subtitle={t("adminAudit.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardContent className="p-4">
          <form onSubmit={apply} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              aria-label={t("adminAudit.filter.actor")}
              placeholder={t("adminAudit.filter.actor")}
              value={filters.actorId}
              onChange={(e) => setFilters({ ...filters, actorId: e.target.value })}
            />
            <Input
              aria-label={t("adminAudit.filter.action")}
              placeholder={t("adminAudit.filter.action")}
              value={filters.action}
              onChange={(e) => setFilters({ ...filters, action: e.target.value })}
            />
            <Input
              aria-label={t("adminAudit.filter.entity")}
              placeholder={t("adminAudit.filter.entity")}
              value={filters.entity}
              onChange={(e) => setFilters({ ...filters, entity: e.target.value })}
            />
            <Input
              aria-label={t("adminAudit.filter.from")}
              type="date"
              value={filters.from}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            />
            <Input
              aria-label={t("adminAudit.filter.to")}
              type="date"
              value={filters.to}
              onChange={(e) => setFilters({ ...filters, to: e.target.value })}
            />
            <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
              <Button type="submit">{t("adminAudit.filter.apply")}</Button>
              <Button type="button" variant="ghost" onClick={reset}>{t("adminAudit.filter.reset")}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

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
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5}><span role="status">{t("common.loading")}</span></TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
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
