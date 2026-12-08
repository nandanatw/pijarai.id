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

export default function WalletPage() {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [buying, setBuying] = useState<string | null>(null);

  async function refresh() {
    try {
      const [w, p] = await Promise.all([api.wallet(), api.packages()]);
      setBalances(w.balances);
      setPackages(p);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function buy(packageId: string) {
    setError("");
    setNotice("");
    setBuying(packageId);
    try {
      const res = (await api.createDeposit(packageId)) as {
        qrString?: string;
        checkoutUrl?: string;
      };
      setNotice(
        res.checkoutUrl
          ? t("wallet.invoiceCheckout", { url: res.checkoutUrl })
          : res.qrString
            ? t("wallet.invoiceQris")
            : t("wallet.invoiceCreated"),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBuying(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("wallet.title")} subtitle={t("wallet.subtitle")} />
      {error && <ErrorNote message={error} />}
      {notice && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success" role="status">
          {notice}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {balances.map((b) => (
          <StatCard
            key={b.tier}
            label={t("dashboard.vault", { tier: b.tier })}
            value={b.balanceTokens.toLocaleString("id-ID")}
            sub={
              b.monthlyQuota > 0
                ? t("wallet.quotaUsed", {
                    used: b.monthUsed.toLocaleString("id-ID"),
                    quota: b.monthlyQuota.toLocaleString("id-ID"),
                  })
                : t("dashboard.availableHolds", {
                    available: b.availableTokens.toLocaleString("id-ID"),
                    holds: b.activeHolds.toLocaleString("id-ID"),
                  })
            }
          />
        ))}
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold text-foreground">{t("wallet.packages")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {packages.map((p) => (
            <Card key={p.id}>
              <CardHeader>
                <CardTitle className="text-base">{p.label}</CardTitle>
                <CardDescription>
                  {t("wallet.millionTokens", {
                    count: (p.tokens / 1_000_000).toLocaleString("id-ID"),
                    tier: p.tier,
                  })}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="text-xl font-semibold tabular-nums text-foreground">
                  Rp{p.priceIdr.toLocaleString("id-ID")}
                </span>
                <Button onClick={() => buy(p.id)} disabled={buying === p.id}>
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
