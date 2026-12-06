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

interface InvoiceRow {
  id: string;
  number: string;
  label: string;
  tier: string;
  tokens: number;
  priceIdr: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

export default function InvoicesPage() {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .invoices()
      .then(setRows)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("invoices.title")} subtitle={t("invoices.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("invoices.col.number")}</TableHead>
                <TableHead>{t("invoices.col.package")}</TableHead>
                <TableHead>{t("invoices.col.tier")}</TableHead>
                <TableHead>{t("invoices.col.tokens")}</TableHead>
                <TableHead>{t("invoices.col.amount")}</TableHead>
                <TableHead>{t("invoices.col.status")}</TableHead>
                <TableHead>{t("invoices.col.date")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyState title={t("invoices.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <code className="text-xs">{r.number}</code>
                    </TableCell>
                    <TableCell>{r.label}</TableCell>
                    <TableCell>{r.tier}</TableCell>
                    <TableCell className="tabular-nums">{r.tokens.toLocaleString("id-ID")}</TableCell>
                    <TableCell className="tabular-nums">Rp{r.priceIdr.toLocaleString("id-ID")}</TableCell>
                    <TableCell>
                      <Badge variant={r.status === "PAID" ? "success" : "warning"}>{r.status}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(r.createdAt).toLocaleDateString("id-ID")}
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
