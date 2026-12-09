"use client";

import { useEffect, useState } from "react";
import { Pencil, Check, X } from "lucide-react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

/** Format a token count with Indonesian thousands separators. */
function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

/**
 * Parse a token amount typed by an admin. Accepts Indonesian formatting:
 * dots as thousands separators and comma as a decimal separator
 * (e.g. "97.556.489.537", "97,5"). Non-numeric characters are ignored and any
 * fractional part is rounded to the nearest whole token.
 */
function parseTokens(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s/g, "").replace(/\./g, "");
  if (cleaned === "") return null;
  // Normalize a decimal comma to a dot, then round.
  const normalized = cleaned.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Math.round(Number(normalized));
  return Number.isSafeInteger(value) ? value : null;
}

interface EditState {
  tier: string;
  balance: string;
  threshold: string;
  note: string;
}

export default function AdminUpstreamQuotaPage() {
  const [rows, setRows] = useState<QuotaView[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<EditState | null>(null);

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

  function startEdit(row: QuotaView) {
    setError("");
    setNotice("");
    setEdit({
      tier: row.tier,
      balance: String(row.balanceTokens),
      threshold: String(row.thresholdTokens),
      note: row.note ?? "",
    });
  }

  async function saveEdit() {
    if (!edit) return;
    setError("");
    setNotice("");
    const balanceTokens = parseTokens(edit.balance);
    if (balanceTokens === null) {
      setError(t("adminQuota.form.invalidBalance"));
      return;
    }
    const thresholdTokens = edit.threshold.trim() === "" ? 0 : parseTokens(edit.threshold);
    if (thresholdTokens === null) {
      setError(t("adminQuota.form.invalidThreshold"));
      return;
    }
    setBusy(true);
    try {
      await api.admin.setUpstreamBalance({
        tier: edit.tier,
        balanceTokens,
        thresholdTokens,
        ...(edit.note.trim() ? { note: edit.note.trim() } : {}),
      });
      setEdit(null);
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
                <TableHead className="text-right">{t("adminQuota.col.actions")}</TableHead>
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
                  const isEditing = edit?.tier === row.tier;
                  const parsedBalance = isEditing ? parseTokens(edit.balance) : null;
                  return (
                    <TableRow key={row.tier}>
                      <TableCell className="font-medium">{row.tier}</TableCell>
                      <TableCell className="tabular-nums">
                        {isEditing ? (
                          <Input
                            type="text"
                            inputMode="numeric"
                            value={edit.balance}
                            onChange={(e) => setEdit({ ...edit, balance: e.target.value })}
                            className="w-44"
                            aria-label={t("adminQuota.form.balance")}
                          />
                        ) : (
                          fmt(row.balanceTokens)
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{fmt(row.consumedSinceCheck)}</TableCell>
                      <TableCell className="tabular-nums font-medium">{fmt(row.remainingTokens)}</TableCell>
                      <TableCell className="tabular-nums">
                        {isEditing ? (
                          <Input
                            type="text"
                            inputMode="numeric"
                            value={edit.threshold}
                            onChange={(e) => setEdit({ ...edit, threshold: e.target.value })}
                            className="w-32"
                            aria-label={t("adminQuota.form.threshold")}
                          />
                        ) : (
                          fmt(row.thresholdTokens)
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {new Date(row.checkedAt).toLocaleString("id-ID")}
                      </TableCell>
                      <TableCell className="text-right">
                        {isEditing ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" onClick={saveEdit} disabled={busy || parsedBalance === null}>
                              <Check className="size-4" />
                              {t("adminQuota.form.save")}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEdit(null)} disabled={busy}>
                              <X className="size-4" />
                              {t("adminQuota.form.cancel")}
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-1">
                            {row.exhausted && row.remainingTokens > 0 ? (
                              <Button size="sm" variant="outline" onClick={() => recover(row.tier)}>
                                {t("adminQuota.recover")}
                              </Button>
                            ) : null}
                            <Button size="sm" variant="outline" onClick={() => startEdit(row)}>
                              <Pencil className="size-4" />
                              {t("adminQuota.edit")}
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {edit && (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/30 p-4">
          <p className="text-sm text-muted-foreground">
            {t("adminQuota.form.editing", { tier: edit.tier })}
          </p>
          {parseTokens(edit.balance) !== null && (
            <p className="text-sm">
              {t("adminQuota.form.preview")}: <span className="font-medium tabular-nums">{fmt(parseTokens(edit.balance) as number)}</span>
            </p>
          )}
          <Input
            value={edit.note}
            onChange={(e) => setEdit({ ...edit, note: e.target.value })}
            placeholder={t("adminQuota.form.note")}
          />
          <p className="text-xs text-muted-foreground">{t("adminQuota.form.formatHint")}</p>
        </div>
      )}
    </div>
  );
}
