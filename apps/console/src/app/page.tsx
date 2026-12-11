import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Plug, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { t } from "@/lib/i18n";
import { BrandMark } from "@/components/brand-mark";
import { LiveNetwork } from "@/components/live-network";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "PijarAI — Satu API, Banyak Kemungkinan.",
  description:
    "Gateway API AI OpenAI-compatible dengan satu saldo token untuk semua model, billing idempotent, dan dashboard untuk mengelola key, saldo, usage, serta playground.",
};

const FEATURES = [
  { icon: Plug, key: "keys" },
  { icon: Wallet, key: "wallet" },
  { icon: ShieldCheck, key: "billing" },
  { icon: Sparkles, key: "playground" },
] as const;

const CAPABILITIES = [
  { titleKey: "landing.why.openai", descKey: "landing.why.openaiDesc" },
  { titleKey: "landing.why.anthropic", descKey: "landing.why.anthropicDesc" },
  { titleKey: "landing.why.billing", descKey: "landing.why.billingDesc" },
] as const;

export default function HomePage() {
  // On the apex the console is same-origin (Caddy proxies it), so links must stay
  // relative. Only use an absolute URL when the storefront is served separately.
  const consoleUrl = (process.env.NEXT_PUBLIC_CONSOLE_URL ?? "").replace(/\/$/, "");
  const docsUrl = process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.pijarai.id";

  return (
    <div className="pijar-glow min-h-screen">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 md:px-6">
        <BrandMark href="/" />
        <nav className="flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <a href={docsUrl}>{t("nav.docs")}</a>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href={`${consoleUrl}/login`}>{t("nav.login")}</Link>
          </Button>
          <Button size="sm" asChild>
            <Link href={`${consoleUrl}/register`}>{t("auth.submit.register")}</Link>
          </Button>
        </nav>
      </header>

      <main>
        {/* Hero */}
<section className="mx-auto w-full max-w-6xl px-4 pb-16 pt-10 md:px-6 md:pb-24 md:pt-20">
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
            <div className="max-w-3xl text-center lg:text-left">
              <Badge variant="outline" className="mb-5 border-brand/40 bg-brand/10 text-brand">
                {t("landing.badge")}
              </Badge>
              <h1 className="text-balance text-4xl font-bold tracking-tight text-foreground sm:text-5xl md:text-6xl">
                {t("landing.title")}
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-pretty text-base text-muted-foreground sm:text-lg lg:mx-0">
                {t("landing.subtitle")}
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
                <Button size="lg" asChild>
                  <Link href={`${consoleUrl}/register`}>
                    {t("auth.submit.register")}
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <a href={docsUrl}>
                    <BookOpen className="size-4" />
                    {t("landing.cta.docs")}
                  </a>
                </Button>
              </div>
            </div>

            <div className="mx-auto w-full max-w-md lg:mx-0 lg:justify-self-end">
              <LiveNetwork />
            </div>
          </div>

          {/* Feature cards */}
          <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div
                key={f.key}
                className="rounded-xl border border-border bg-card/60 p-5 transition-colors hover:border-brand/40 hover:bg-card"
              >
                <div className="mb-3 inline-flex size-9 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-brand-2 text-brand-foreground">
                  <f.icon className="size-5" />
                </div>
                <h3 className="text-sm font-semibold text-foreground">
                  {t(`landing.feature.${f.key}.title`)}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t(`landing.feature.${f.key}.desc`)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Why */}
        <section className="border-t border-border bg-card/30">
          <div className="mx-auto w-full max-w-6xl px-4 py-16 md:px-6 md:py-24">
            <h2 className="text-center text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {t("landing.why.title")}
            </h2>
            <div className="mt-12 grid gap-8 md:grid-cols-3">
              {CAPABILITIES.map((c) => (
                <div key={c.titleKey} className="text-center md:text-left">
                  <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gradient-to-r from-brand to-brand-2 md:mx-0" />
                  <h3 className="text-base font-semibold text-foreground">{t(c.titleKey)}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{t(c.descKey)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA band */}
        <section className="mx-auto w-full max-w-6xl px-4 py-16 md:px-6 md:py-24">
          <div className="overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-secondary/60 to-card p-8 text-center md:p-14">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {t("landing.title")}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">{t("brand.tagline")}</p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link href={`${consoleUrl}/dashboard`}>
                  {t("landing.cta.dashboard")}
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href={`${consoleUrl}/dashboard/playground`}>
                  <Sparkles className="size-4" />
                  {t("landing.cta.playground")}
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 px-4 md:flex-row md:px-6">
          <p className="text-xs text-muted-foreground">
            {t("landing.footer.tagline", { tagline: t("brand.tagline") })}
          </p>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <a href={docsUrl} className="hover:text-foreground">
              {t("nav.docs")}
            </a>
            <Link href={`${consoleUrl}/login`} className="hover:text-foreground">
              {t("nav.login")}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
