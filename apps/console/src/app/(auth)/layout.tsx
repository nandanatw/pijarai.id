import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { t } from "@/lib/i18n";

/** Minimal auth layout: no sidebar or app nav, just a centered card frame. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="pijar-glow flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-8">
        <BrandMark href={null} />
      </Link>
      <div className="w-full max-w-md">{children}</div>
      <p className="mt-8 text-center text-xs text-muted-foreground">
        {t("brand.name")} — {t("brand.tagline")}
      </p>
    </div>
  );
}
