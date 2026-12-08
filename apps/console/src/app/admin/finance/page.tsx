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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

interface DepositRow {
  id: string;
  customerEmail: string;
  label: string;
  tier: string;
  priceIdr: number;
  tokens: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

interface LedgerRow {
  id: string;
  customerEmail: string;
  tier: string;
  type: string;
  tokens: number;
  balanceAfter: number;
  actorType: string;
  reason: string | null;
  createdAt: string;
}

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

export default function AdminFinancePage() {
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [form, setForm] = useState({ tier: "REGULAR", tokens: "", priceIdr: "", label: "" });
  const [error, setError] = useState("");

  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [depositStatus, setDepositStatus] = useState("");
  const [depositSummary, setDepositSummary] = useState({ paidCount: 0, paidIdr: 0 });

  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [ledgerTier, setLedgerTier] = useState("");

  async function refreshPackages() {
    setError("");
    try {
      setPackages(await api.admin.packages());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function refreshDeposits() {
    try {
      const res = await api.admin.deposits(1, depositStatus);
      setDeposits(res.items);
      setDepositSummary(res.summary);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function refreshLedger() {
    try {
      const res = await api.admin.ledger(1, { tier: ledgerTier });
      setLedger(res.items);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refreshPackages();
    void refreshDeposits();
    void refreshLedger();
  }, []);

  useEffect(() => {
    void refreshDeposits();
  }, [depositStatus]);

  useEffect(() => {
    void refreshLedger();
  }, [ledgerTier]);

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
      await refreshPackages();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggle(p: PackageRow) {
    try {
      await api.admin.updatePackage(p.id, { active: !p.active });
      await refreshPackages();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminFinance.title")} subtitle={t("adminFinance.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Tabs defaultValue="packages" className="gap-4">
        <TabsList>
          <TabsTrigger value="packages">{t("adminFinance.tab.packages")}</TabsTrigger>
          <TabsTrigger value="deposits">{t("adminFinance.tab.deposits")}</TabsTrigger>
          <TabsTrigger value="ledger">{t("adminFinance.tab.ledger")}</TabsTrigger>
        </TabsList>

        <TabsContent value="packages" className="flex flex-col gap-6">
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
                          <TableCell className="tabular-nums">{fmt(p.tokens)}</TableCell>
                          <TableCell className="tabular-nums">Rp{fmt(p.priceIdr)}</TableCell>
                          <TableCell className="tabular-nums">Rp{fmt(Math.round(margin))}</TableCell>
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
        </TabsContent>

        <TabsContent value="deposits" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {t("adminFinance.deposits.summary")
                .replace("{count}", String(depositSummary.paidCount))
                .replace("{amount}", fmt(depositSummary.paidIdr))}
            </p>
            <select
              value={depositStatus}
              onChange={(e) => setDepositStatus(e.target.value)}
              className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm"
            >
              <option value="">{t("adminFinance.deposits.filterAll")}</option>
              <option value="PENDING">PENDING</option>
              <option value="PAID">PAID</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="FAILED">FAILED</option>
            </select>
          </div>
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("adminFinance.deposits.col.date")}</TableHead>
                    <TableHead>{t("adminFinance.deposits.col.customer")}</TableHead>
                    <TableHead>{t("adminFinance.deposits.col.package")}</TableHead>
                    <TableHead>{t("adminFinance.deposits.col.amount")}</TableHead>
                    <TableHead>{t("adminFinance.deposits.col.status")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deposits.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5}>
                        <EmptyState title={t("adminFinance.deposits.empty")} />
                      </TableCell>
                    </TableRow>
                  ) : (
                    deposits.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {new Date(d.createdAt).toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell>{d.customerEmail}</TableCell>
                        <TableCell>
                          {d.label} <span className="text-muted-foreground">({d.tier})</span>
                        </TableCell>
                        <TableCell className="tabular-nums">Rp{fmt(d.priceIdr)}</TableCell>
                        <TableCell>
                          <Badge variant={d.status === "PAID" ? "success" : "warning"}>{d.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ledger" className="flex flex-col gap-4">
          <div className="flex justify-end">
            <select
              value={ledgerTier}
              onChange={(e) => setLedgerTier(e.target.value)}
              className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm"
            >
              <option value="">{t("adminFinance.filterAllTier")}</option>
              <option value="REGULAR">REGULAR</option>
              <option value="PREMIUM">PREMIUM</option>
            </select>
          </div>
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("adminFinance.ledger.col.time")}</TableHead>
                    <TableHead>{t("adminFinance.ledger.col.customer")}</TableHead>
                    <TableHead>{t("adminFinance.ledger.col.tier")}</TableHead>
                    <TableHead>{t("adminFinance.ledger.col.type")}</TableHead>
                    <TableHead>{t("adminFinance.ledger.col.tokens")}</TableHead>
                    <TableHead>{t("adminFinance.ledger.col.balance")}</TableHead>
                    <TableHead>{t("adminFinance.ledger.col.actor")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ledger.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7}>
                        <EmptyState title={t("adminFinance.ledger.empty")} />
                      </TableCell>
                    </TableRow>
                  ) : (
                    ledger.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {new Date(e.createdAt).toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell>{e.customerEmail}</TableCell>
                        <TableCell>{e.tier}</TableCell>
                        <TableCell>
                          <code className="text-xs">{e.type}</code>
                        </TableCell>
                        <TableCell
                          className={`tabular-nums ${e.tokens < 0 ? "text-destructive" : "text-success"}`}
                        >
                          {e.tokens > 0 ? "+" : ""}
                          {fmt(e.tokens)}
                        </TableCell>
                        <TableCell className="tabular-nums">{fmt(e.balanceAfter)}</TableCell>
                        <TableCell className="text-muted-foreground">{e.actorType}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
