"use client";

import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface CustomerRow {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  createdAt: string;
  balances: Array<{ tier: string; balanceTokens: number }>;
}

interface Detail {
  id: string;
  email: string;
  name: string;
  status: string;
  emailVerified: boolean;
  balances: Array<{ tier: string; balanceTokens: number; monthlyQuota: number }>;
  apiKeys: Array<{ id: string; prefix: string; last4: string; name: string; status: string }>;
  hasMirrorKey: boolean;
}

export default function AdminCustomersPage() {
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [refund, setRefund] = useState({ tier: "REGULAR", tokens: "", reason: "" });
  const [quota, setQuotaForm] = useState({ tier: "REGULAR", tokens: "" });
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    email: "",
    name: "",
    password: "",
    apiKeyName: "",
    initialBalanceTier: "",
    initialBalanceTokens: "",
  });
  const [newKey, setNewKey] = useState<{ id: string; key: string; last4: string } | null>(null);
  const [createBusy, setCreateBusy] = useState(false);

  async function refresh() {
    setError("");
    try {
      const res = await api.admin.customers(q, status);
      setRows(res.items);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function open(id: string) {
    try {
      setDetail(await api.admin.customer(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggleStatus(row: CustomerRow) {
    const next = row.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      await api.admin.setCustomerStatus(row.id, next);
      await refresh();
      if (detail?.id === row.id) await open(row.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(row: CustomerRow) {
    if (!window.confirm(t("adminCustomers.deleteConfirm", { email: row.email }))) return;
    try {
      await api.admin.deleteCustomer(row.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function doRefund() {
    if (!detail) return;
    const tokens = Number(refund.tokens);
    const current = detail.balances.find((b) => b.tier === refund.tier)?.balanceTokens ?? 0;
    if (!Number.isFinite(tokens) || tokens <= 0) {
      setError(t("adminCustomers.refundInvalidAmount"));
      return;
    }
    const confirmText = t("adminCustomers.refundConfirm", {
      email: detail.email,
      tier: refund.tier,
      tokens: tokens.toLocaleString("id-ID"),
      before: current.toLocaleString("id-ID"),
      after: (current + tokens).toLocaleString("id-ID"),
      reason: refund.reason,
    });
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    try {
      const key = JSON.stringify(["staff-refund", detail.id, refund.tier, tokens, refund.reason]);
      const operationId = sessionStorage.getItem(key) ?? crypto.randomUUID();
      sessionStorage.setItem(key, operationId);
      await api.admin.refund(detail.id, refund.tier, tokens, refund.reason, operationId);
      sessionStorage.removeItem(key);
      setRefund({ tier: "REGULAR", tokens: "", reason: "" });
      await open(detail.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function provisionKey() {
    if (!detail) return;
    setBusy(true);
    try {
      await api.admin.provisionMirrorKey(detail.id);
      await open(detail.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doSetQuota() {
    if (!detail) return;
    setBusy(true);
    try {
      await api.admin.setQuota(detail.id, quota.tier, Number(quota.tokens));
      setQuotaForm({ tier: "REGULAR", tokens: "" });
      await open(detail.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resetAccess() {
    if (!detail) return;
    if (!window.confirm(t("adminCustomers.resetConfirm"))) return;
    setBusy(true);
    try {
      await api.admin.resetAccess(detail.id);
      await open(detail.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doCreate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setCreateBusy(true);
    setNewKey(null);
    const initialBalanceTokens = Number(createForm.initialBalanceTokens);
    try {
      const res = await api.admin.createCustomer({
        email: createForm.email,
        name: createForm.name,
        password: createForm.password,
        ...(createForm.apiKeyName.trim() ? { apiKeyName: createForm.apiKeyName.trim() } : {}),
        ...(createForm.initialBalanceTier && initialBalanceTokens > 0
          ? { initialBalanceTier: createForm.initialBalanceTier, initialBalanceTokens }
          : {}),
      });
      setNewKey(res.apiKey);
      setCreateForm({
        email: "",
        name: "",
        password: "",
        apiKeyName: "",
        initialBalanceTier: "",
        initialBalanceTokens: "",
      });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreateBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("adminCustomers.title")}
        subtitle={t("adminCustomers.subtitle")}
        actions={
          <Button variant="outline" onClick={() => setShowCreate((v) => !v)}>
            <Plus className="size-4" />
            {t("adminCustomers.createTitle")}
          </Button>
        }
      />
      {error && <ErrorNote message={error} />}

      {showCreate && (
        <Card>
          <CardContent className="p-4">
            <form onSubmit={doCreate} className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label className="text-sm">{t("adminCustomers.createEmail")}</label>
                <Input
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm">{t("adminCustomers.createName")}</label>
                <Input
                  required
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm">{t("adminCustomers.createPassword")}</label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm">{t("adminCustomers.createApiKeyName")}</label>
                <Input
                  value={createForm.apiKeyName}
                  onChange={(e) => setCreateForm({ ...createForm, apiKeyName: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm">{t("adminCustomers.createInitialTier")}</label>
                <select
                  value={createForm.initialBalanceTier}
                  onChange={(e) => setCreateForm({ ...createForm, initialBalanceTier: e.target.value })}
                  className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm"
                >
                  <option value="">{t("adminCustomers.createInitialNone")}</option>
                  <option value="REGULAR">REGULAR</option>
                  <option value="PREMIUM">PREMIUM</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm">{t("adminCustomers.createInitialTokens")}</label>
                <Input
                  type="number"
                  min={1}
                  disabled={!createForm.initialBalanceTier}
                  value={createForm.initialBalanceTokens}
                  onChange={(e) => setCreateForm({ ...createForm, initialBalanceTokens: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  disabled={createBusy || !createForm.email || !createForm.name || createForm.password.length < 8}
                >
                  {createBusy ? t("adminCustomers.createBusy") : t("adminCustomers.createSubmit")}
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">{t("adminCustomers.createNote")}</p>
              </div>
            </form>

            {newKey && (
              <div className="mt-3 rounded-md border border-success/40 bg-success/10 p-3">
                <p className="text-sm font-medium">{t("adminCustomers.newKeyTitle")}</p>
                <code className="mt-1 block break-all text-sm">{newKey.key}</code>
                <p className="mt-1 text-xs text-muted-foreground">{t("adminCustomers.newKeyNote")}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="flex flex-wrap gap-2">
          <Input
            placeholder={t("adminCustomers.searchPlaceholder")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-w-[200px] flex-1"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm text-foreground"
          >
            <option value="">{t("adminCustomers.allStatus")}</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
          <Button onClick={refresh}>
            <Search className="size-4" />
            {t("common.search")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminCustomers.col.email")}</TableHead>
                <TableHead>{t("adminCustomers.col.name")}</TableHead>
                <TableHead>{t("adminCustomers.col.status")}</TableHead>
                <TableHead>{t("adminCustomers.col.regular")}</TableHead>
                <TableHead>{t("adminCustomers.col.premium")}</TableHead>
                <TableHead className="text-right">{t("adminCustomers.col.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState title={t("adminCustomers.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.email}</TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>
                      <Badge variant={r.status === "ACTIVE" ? "success" : "warning"}>{r.status}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {(r.balances.find((b) => b.tier === "REGULAR")?.balanceTokens ?? 0).toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {(r.balances.find((b) => b.tier === "PREMIUM")?.balanceTokens ?? 0).toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => open(r.id)}>
                          {t("adminCustomers.detail")}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => toggleStatus(r)}>
                          {r.status === "ACTIVE" ? t("adminCustomers.suspend") : t("adminCustomers.activate")}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => remove(r)}>
                          <span className="text-destructive">{t("common.delete")}</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{detail?.name}</DialogTitle>
          </DialogHeader>
          {detail && (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                {detail.email} · {detail.status} ·{" "}
                {detail.emailVerified ? t("adminCustomers.emailVerified") : t("adminCustomers.emailUnverified")}
              </p>
              <p className="text-sm text-muted-foreground">
                {t("adminCustomers.mirrorKey")}:{" "}
                {detail.hasMirrorKey ? t("adminCustomers.mirrorKeyHave") : t("adminCustomers.mirrorKeyNone")}
                {!detail.hasMirrorKey && (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="text-primary underline-offset-4 hover:underline disabled:opacity-50"
                      onClick={provisionKey}
                      disabled={busy}
                    >
                      {t("adminCustomers.provision")}
                    </button>
                  </>
                )}
                {detail.hasMirrorKey && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="text-destructive underline-offset-4 hover:underline disabled:opacity-50"
                      onClick={resetAccess}
                      disabled={busy}
                    >
                      {t("adminCustomers.resetAccess")}
                    </button>
                  </>
                )}
              </p>

              <div className="grid grid-cols-2 gap-3">
                {detail.balances.map((b) => (
                  <div key={b.tier} className="rounded-lg border border-border bg-secondary/40 p-3">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">{b.tier}</div>
                    <div className="text-lg font-semibold tabular-nums">{b.balanceTokens.toLocaleString("id-ID")}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("adminCustomers.quotaLabel")}: {b.monthlyQuota > 0 ? b.monthlyQuota.toLocaleString("id-ID") : t("adminCustomers.quotaUnlimited")}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                <h4 className="text-sm font-medium">{t("adminCustomers.quotaTitle")}</h4>
                <p className="text-xs text-muted-foreground">{t("adminCustomers.quotaHint")}</p>
                <div className="flex gap-2">
                  <select
                    value={quota.tier}
                    onChange={(e) => setQuotaForm({ ...quota, tier: e.target.value })}
                    className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm"
                  >
                    <option value="REGULAR">REGULAR</option>
                    <option value="PREMIUM">PREMIUM</option>
                  </select>
                  <Input
                    placeholder={t("adminCustomers.quotaPlaceholder")}
                    inputMode="numeric"
                    value={quota.tokens}
                    onChange={(e) => setQuotaForm({ ...quota, tokens: e.target.value })}
                    className="flex-1"
                  />
                  <Button variant="outline" onClick={doSetQuota} disabled={busy || quota.tokens === ""}>
                    {t("adminCustomers.quotaSave")}
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <h4 className="text-sm font-medium">{t("adminCustomers.refundTitle")}</h4>
                <p className="text-xs text-muted-foreground">{t("adminCustomers.balanceHint")}</p>
                <div className="flex gap-2">
                  <select
                    value={refund.tier}
                    onChange={(e) => setRefund({ ...refund, tier: e.target.value })}
                    className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm"
                  >
                    <option value="REGULAR">REGULAR</option>
                    <option value="PREMIUM">PREMIUM</option>
                  </select>
                  <Input
                    placeholder="token"
                    inputMode="numeric"
                    value={refund.tokens}
                    onChange={(e) => setRefund({ ...refund, tokens: e.target.value })}
                    className="flex-1"
                  />
                </div>
                <Input
                  placeholder={t("adminCustomers.reasonPlaceholder")}
                  value={refund.reason}
                  onChange={(e) => setRefund({ ...refund, reason: e.target.value })}
                />
                {detail && refund.tokens !== "" && Number(refund.tokens) > 0 && (
                  <p className="text-xs text-muted-foreground" role="status">
                    {t("adminCustomers.refundPreview", {
                      email: detail.email,
                      tier: refund.tier,
                      before: (detail.balances.find((b) => b.tier === refund.tier)?.balanceTokens ?? 0).toLocaleString("id-ID"),
                      after: ((detail.balances.find((b) => b.tier === refund.tier)?.balanceTokens ?? 0) + Number(refund.tokens)).toLocaleString("id-ID"),
                    })}
                  </p>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDetail(null)}>
              {t("common.close")}
            </Button>
            <Button onClick={doRefund} disabled={busy || !refund.tokens || !refund.reason}>
              {t("adminCustomers.creditToVault")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
