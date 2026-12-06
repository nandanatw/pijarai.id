"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface RunRow {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  diffCount: number;
}

export default function AdminReconciliationPage() {
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.admin
      .reconciliation()
      .then(setRuns)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminReconciliation.title")} subtitle={t("adminReconciliation.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminReconciliation.col.start")}</TableHead>
                <TableHead>{t("adminReconciliation.col.finish")}</TableHead>
                <TableHead>{t("adminReconciliation.col.status")}</TableHead>
                <TableHead>{t("adminReconciliation.col.diffs")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState title={t("adminReconciliation.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                runs.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {new Date(r.startedAt).toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {r.finishedAt ? new Date(r.finishedAt).toLocaleString("id-ID") : t("common.none")}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.status === "COMPLETED" ? "success" : "warning"}>{r.status}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">{r.diffCount}</TableCell>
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
