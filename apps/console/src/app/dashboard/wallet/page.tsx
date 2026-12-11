"use client";

import { useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface Balance {
  tier: string;
  kind?: "COMBINED";
  balanceTokens: number;
  activeHolds: number;
  availableTokens: number;
  monthlyQuota: number;
  monthUsed: number;
}
interface PackageRow {
  id: string;
  label: string;
  tier: string;
  tokens: number;
  priceIdr: number;
}
interface DepositRow { id: string; priceIdr: number; status: string; createdAt: string }
interface Checkout { id: string; status: string; providerRef: string; checkoutUrl?: string; qrString?: string; expiresAt: string | null }

/** Compact token label: 1_500_000_000 -> "1,5B". */
function formatTokens(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}M`;
  return value.toLocaleString("id-ID");
}

export default function WalletPage() {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [buying, setBuying] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [w, p, d] = await Promise.all([api.wallet(), api.packages(), api.deposits()]);
      setBalances(w.balances);
      setPackages(p);
      setDeposits(d as DepositRow[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function buy(packageId: string) {
    setError("");
    setBuying(packageId);
    try {
      setCheckout(await api.createDeposit(packageId) as Checkout);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBuying(null);
    }
  }

  const status = deposits.find((d) => d.id === checkout?.id)?.status ?? checkout?.status;
const total = balances[0];
      const isEmpty = !loading && !error && (!total || total.balanceTokens <= 0);

      return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("wallet.title")} subtitle={t("wallet.subtitle")} />
      {error && <ErrorNote message={error} onRetry={refresh} />}
      {loading && <p role="status">{t("common.loading")}</p>}
      {checkout && (
        <section className="grid gap-3 rounded-lg border border-brand/40 bg-card p-4">
          <p role="status">{t("wallet.invoiceCreated")} · {checkout.providerRef} · {status}</p>
          {checkout.expiresAt && <p>{t("wallet.deadline", { date: new Date(checkout.expiresAt).toLocaleString("id-ID") })}</p>}
          {status === "PENDING" && checkout.checkoutUrl && /^https:\/\//i.test(checkout.checkoutUrl) && <a className="text-primary underline" href={checkout.checkoutUrl} target="_blank" rel="noreferrer">{t("wallet.openPayment")}</a>}
          {status === "PENDING" && checkout.qrString && <label>{t("wallet.qrPayload")}<textarea className="block w-full bg-background p-2 font-mono text-sm" readOnly value={checkout.qrString} onFocus={(event) => event.target.select()} /></label>}
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {total ? (
          <StatCard
            label={t("wallet.singlePool")}
            value={formatTokens(total.balanceTokens)}
            sub={
              total.monthlyQuota > 0
                ? t("wallet.quotaUsed", {
                    used: formatTokens(total.monthUsed),
                    quota: formatTokens(total.monthlyQuota),
                  })
                : t("dashboard.availableHolds", {
                    available: formatTokens(total.availableTokens),
                    holds: formatTokens(total.activeHolds),
                  })
            }
          />
        ) : isEmpty ? (
          <p className="text-sm text-muted-foreground">{t("wallet.noBalance")}</p>
        ) : null}
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold text-foreground">{t("wallet.recentPayments")}</h2>
        <Button variant="outline" disabled={loading || buying !== null} onClick={refresh}>{t("wallet.refreshStatus")}</Button>
        <a className="ml-3 text-primary underline" href="/dashboard/invoices">{t("nav.invoices")}</a>
        {deposits.length === 0 ? !loading && !error && <p className="text-sm text-muted-foreground">{t("wallet.noPayments")}</p> : (
          <div className="space-y-2">
            {deposits.slice(0, 5).map((d) => <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
              <span className="text-muted-foreground">{new Date(d.createdAt).toLocaleString("id-ID")}</span>
              <span className="font-medium text-foreground">Rp{d.priceIdr.toLocaleString("id-ID")}</span>
              <span className="text-muted-foreground">{d.status}</span>
            </div>)}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold text-foreground">{t("wallet.packages")}</h2>
        {!loading && !error && !packages.length && <p>{t("wallet.noPackages")}</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {packages.map((p) => (
            <Card key={p.id}>
              <CardHeader>
                <CardTitle className="text-base">{p.label}</CardTitle>
                <CardDescription>
                  {t("wallet.millionTokens", {
                    count: formatTokens(p.tokens),
                  })}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="text-xl font-semibold tabular-nums text-foreground">
                  Rp{p.priceIdr.toLocaleString("id-ID")}
                </span>
                <Button onClick={() => buy(p.id)} disabled={buying !== null || loading}>
                  <CreditCard className="size-4" />
                  {t("wallet.buy")}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
