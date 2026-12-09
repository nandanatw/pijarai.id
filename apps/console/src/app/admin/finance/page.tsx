"use client";

import { useCallback, useEffect, useState } from "react";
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

function useHistory<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<{ load: typeof load; data?: T; error?: string }>();
  useEffect(() => {
    let current = true;
    load().then(
      (data) => { if (current) setResult({ load, data }); },
      (error: Error) => { if (current) setResult({ load, error: error.message }); },
    );
    return () => { current = false; };
  }, [load]);
  return result?.load === load ? result : undefined;
}

// Both finance endpoints default to 50 rows per page.
const PAGE_SIZE = 50;
function Pager({page, total, count, change}: {page: number; total: number; count: number; change: (page: number) => void}) {
  const offset = (page - 1) * PAGE_SIZE;
  return <div className="flex flex-wrap items-center gap-2">
    <span role="status" className="mr-auto text-sm text-muted-foreground">{t("adminFinance.range").replace("{start}", fmt(count ? offset + 1 : 0)).replace("{end}", fmt(count ? offset + count : 0)).replace("{total}", fmt(total))}</span>
    <Button variant="outline" disabled={page <= 1} onClick={() => change(page - 1)}>{t("common.prev")}</Button>
    <Button variant="outline" disabled={offset + PAGE_SIZE >= total} onClick={() => change(page + 1)}>{t("common.next")}</Button>
  </div>;
}

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

export default function AdminFinancePage() {
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [form, setForm] = useState({ tier: "REGULAR", tokens: "", priceIdr: "", label: "" });
  const [error, setError] = useState("");

  const [depositPage, setDepositPage] = useState(1);
  const [depositStatus, setDepositStatus] = useState("");
  const deposits = useHistory(useCallback(() => api.admin.deposits(depositPage, depositStatus), [depositPage, depositStatus]));

  const [ledgerPage, setLedgerPage] = useState(1);
  const [customerDraft, setCustomerDraft] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [ledgerTier, setLedgerTier] = useState("");
  const ledger = useHistory(useCallback(() => api.admin.ledger(ledgerPage, { tier: ledgerTier, customerId }), [ledgerPage, ledgerTier, customerId]));

  async function refreshPackages() {
    setError("");
    try {
      setPackages(await api.admin.packages());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refreshPackages();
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
              {deposits?.data && t("adminFinance.deposits.summary")
                .replace("{count}", fmt(deposits.data.summary.paidCount))
                .replace("{amount}", fmt(deposits.data.summary.paidIdr))}
            </p>
            <select
              value={depositStatus}
              aria-label={t("adminFinance.deposits.col.status")}
              onChange={(e) => { setDepositStatus(e.target.value); setDepositPage(1); }}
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
                  {!deposits?.data?.items.length ? (
                    <TableRow>
                      <TableCell colSpan={5}>
                        {!deposits ? <span role="status">{t("common.loading")}</span> : deposits.error ? <ErrorNote message={deposits.error} /> : <EmptyState title={t("adminFinance.deposits.empty")} />}
                      </TableCell>
                    </TableRow>
                  ) : (
                    deposits.data.items.map((d) => (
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
          {deposits?.data && <Pager page={depositPage} total={deposits.data.total} count={deposits.data.items.length} change={setDepositPage} />}
        </TabsContent>

        <TabsContent value="ledger" className="flex flex-col gap-4">
          <div className="flex flex-wrap justify-end gap-2">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setCustomerId(customerDraft.trim()); setLedgerPage(1); }}>
              <Input aria-label={t("adminFinance.customerId")} placeholder={t("adminFinance.customerId")} value={customerDraft} onChange={(e) => setCustomerDraft(e.target.value)} />
              <Button type="submit" variant="outline">{t("adminFinance.applyFilter")}</Button>
            </form>
            <select
              value={ledgerTier}
              aria-label={t("adminFinance.ledger.col.tier")}
              onChange={(e) => { setLedgerTier(e.target.value); setLedgerPage(1); }}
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
                    <TableHead>{t("adminFinance.ledger.col.reason")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!ledger?.data?.items.length ? (
                    <TableRow>
                      <TableCell colSpan={8}>
                        {!ledger ? <span role="status">{t("common.loading")}</span> : ledger.error ? <ErrorNote message={ledger.error} /> : <EmptyState title={t("adminFinance.ledger.empty")} />}
                      </TableCell>
                    </TableRow>
                  ) : (
                    ledger.data.items.map((e) => (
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
                        <TableCell className="break-words">{e.reason || "–"}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {ledger?.data && <Pager page={ledgerPage} total={ledger.data.total} count={ledger.data.items.length} change={setLedgerPage} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
