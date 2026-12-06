import Link from "next/link";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

/** PijarAI wordmark with the gradient brand tile. */
export function BrandMark({
  href = "/dashboard",
  size = "md",
  className,
}: {
  href?: string | null;
  size?: "sm" | "md";
  className?: string;
}) {
  const tile = size === "sm" ? "size-7 text-sm" : "size-8 text-base";
  const content = (
    <span className={cn("flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "inline-flex items-center justify-center rounded-lg font-black text-brand-foreground",
          "bg-gradient-to-br from-brand to-brand-2",
          tile,
        )}
      >
        P
      </span>
      <span className="text-base font-bold tracking-tight text-foreground">{t("brand.name")}</span>
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="inline-flex items-center">
      {content}
    </Link>
  );
}
