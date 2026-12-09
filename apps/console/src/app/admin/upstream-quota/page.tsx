"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface QuotaView {
  tier: string;
  balanceTokens: number;
  thresholdTokens: number;
  consumedSinceCheck: number;
  remainingTokens: number;
  exhausted: boolean;
  exhaustedAt: string | null;
  note: string | null;
  checkedAt: string;
}

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

function normalizeTokenInput(value: string): string {
  return value.replace(/[.\s,]/g, "").replace(/\D/g, "");
}

export default function AdminUpstreamQuotaPage() {
  const [rows, setRows] = useState<QuotaView[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tier, setTier] = useState("REGULAR");
  const [balance, setBalance] = useState("");
  const [threshold, setThreshold] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      setRows(await api.admin.upstreamQuota());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    const normalizedBalance = normalizeTokenInput(balance);
    const normalizedThreshold = normalizeTokenInput(threshold);
    if (!normalizedBalance) {
      setError(t("adminQuota.form.invalidBalance"));
      return;
    }
    setBusy(true);
    try {
      await api.admin.setUpstreamBalance({
        tier,
        balanceTokens: Number(normalizedBalance),
        ...(normalizedThreshold ? { thresholdTokens: Number(normalizedThreshold) } : {}),
        ...(note ? { note } : {}),
      });
      setBalance("");
      setThreshold("");
      setNote("");
      setNotice(t("adminQuota.form.saved"));
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function recover(targetTier: string) {
    setError("");
    setNotice("");
    try {
      await api.admin.recoverUpstream(targetTier);
      setNotice(t("adminQuota.recovered").replace("{tier}", targetTier));
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function statusOf(row: QuotaView): { label: string; variant: "success" | "warning" | "destructive" } {
    if (row.exhausted) return { label: t("adminQuota.status.exhausted"), variant: "destructive" };
    if (row.thresholdTokens > 0 && row.remainingTokens <= row.thresholdTokens) {
      return { label: t("adminQuota.status.low"), variant: "warning" };
    }
    return { label: t("adminQuota.status.ok"), variant: "success" };
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminQuota.title")} subtitle={t("adminQuota.subtitle")} />
      {error && <ErrorNote message={error} onRetry={refresh} />}
      {notice && <p className="text-sm text-emerald-500">{notice}</p>}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminQuota.col.tier")}</TableHead>
                <TableHead>{t("adminQuota.col.balance")}</TableHead>
                <TableHead>{t("adminQuota.col.consumed")}</TableHead>
                <TableHead>{t("adminQuota.col.remaining")}</TableHead>
                <TableHead>{t("adminQuota.col.threshold")}</TableHead>
                <TableHead>{t("adminQuota.col.status")}</TableHead>
                <TableHead>{t("adminQuota.col.checked")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8}>
                    <EmptyState title={t("common.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => {
                  const status = statusOf(row);
                  return (
                    <TableRow key={row.tier}>
                      <TableCell className="font-medium">{row.tier}</TableCell>
                      <TableCell className="tabular-nums">{fmt(row.balanceTokens)}</TableCell>
                      <TableCell className="tabular-nums">{fmt(row.consumedSinceCheck)}</TableCell>
                      <TableCell className="tabular-nums font-medium">{fmt(row.remainingTokens)}</TableCell>
                      <TableCell className="tabular-nums">{fmt(row.thresholdTokens)}</TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {new Date(row.checkedAt).toLocaleString("id-ID")}
                      </TableCell>
                      <TableCell>
                        {row.exhausted && row.remainingTokens > 0 ? (
                          <Button size="sm" variant="outline" onClick={() => recover(row.tier)}>
                            {t("adminQuota.recover")}
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("adminQuota.form.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={save} className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quota-tier">{t("adminQuota.col.tier")}</Label>
                <select
                  id="quota-tier"
                  value={tier}
                  onChange={(e) => setTier(e.target.value)}
                  className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                >
                  <option value="REGULAR">REGULAR</option>
                  <option value="PREMIUM">PREMIUM</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quota-balance">{t("adminQuota.form.balance")}</Label>
                <Input
                  id="quota-balance"
                  type="text"
                  inputMode="numeric"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  required
                  className="w-48"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quota-threshold">{t("adminQuota.form.threshold")}</Label>
                <Input
                  id="quota-threshold"
                  type="text"
                  inputMode="numeric"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="w-48"
                />
              </div>
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor="quota-note">{t("adminQuota.form.note")}</Label>
                <Input id="quota-note" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <div>
              <Button type="submit" disabled={busy || balance === ""}>
                {t("adminQuota.form.save")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
