"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface PackageRow {
  id: string;
  label: string;
  tier: string;
  tokens: number;
  priceIdr: number;
  active: boolean;
}

export default function AdminFinancePage() {
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [form, setForm] = useState({ tier: "REGULAR", tokens: "", priceIdr: "", label: "" });
  const [error, setError] = useState("");

  async function refresh() {
    setError("");
    try {
      setPackages(await api.admin.packages());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function create() {
    setError("");
    try {
      await api.admin.createPackage({
        tier: form.tier,
        tokens: Number(form.tokens),
        priceIdr: Number(form.priceIdr),
        label: form.label,
      });
      setForm({ tier: "REGULAR", tokens: "", priceIdr: "", label: "" });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggle(p: PackageRow) {
    try {
      await api.admin.updatePackage(p.id, { active: !p.active });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminFinance.title")} subtitle={t("adminFinance.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("adminFinance.addPackage")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <select
            value={form.tier}
            onChange={(e) => setForm({ ...form, tier: e.target.value })}
            className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm"
          >
            <option value="REGULAR">REGULAR</option>
            <option value="PREMIUM">PREMIUM</option>
          </select>
          <Input
            placeholder={t("adminFinance.placeholderLabel")}
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
            className="min-w-[140px] flex-1"
          />
          <Input
            placeholder={t("adminFinance.placeholderTokens")}
            inputMode="numeric"
            value={form.tokens}
            onChange={(e) => setForm({ ...form, tokens: e.target.value })}
          />
          <Input
            placeholder={t("adminFinance.placeholderPrice")}
            inputMode="numeric"
            value={form.priceIdr}
            onChange={(e) => setForm({ ...form, priceIdr: e.target.value })}
          />
          <Button onClick={create} disabled={!form.label || !form.tokens || !form.priceIdr}>
            <Plus className="size-4" />
            {t("adminFinance.add")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminFinance.col.label")}</TableHead>
                <TableHead>{t("adminFinance.col.tier")}</TableHead>
                <TableHead>{t("adminFinance.col.tokens")}</TableHead>
                <TableHead>{t("adminFinance.col.price")}</TableHead>
                <TableHead>{t("adminFinance.col.margin")}</TableHead>
                <TableHead>{t("adminFinance.col.active")}</TableHead>
                <TableHead className="text-right">{t("adminFinance.col.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {packages.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyState />
                  </TableCell>
                </TableRow>
              ) : (
                packages.map((p) => {
                  const refCost = p.tier === "PREMIUM" ? 29 : 25;
                  const margin = p.priceIdr / (p.tokens / 1_000_000) - refCost;
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">{p.label}</TableCell>
                      <TableCell>{p.tier}</TableCell>
                      <TableCell className="tabular-nums">{p.tokens.toLocaleString("id-ID")}</TableCell>
                      <TableCell className="tabular-nums">Rp{p.priceIdr.toLocaleString("id-ID")}</TableCell>
                      <TableCell className="tabular-nums">Rp{Math.round(margin).toLocaleString("id-ID")}</TableCell>
                      <TableCell>
                        <Badge variant={p.active ? "success" : "warning"}>
                          {p.active ? t("common.active") : t("common.inactive")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => toggle(p)}>
                          {p.active ? t("adminFinance.deactivate") : t("adminFinance.activate")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
