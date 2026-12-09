"use client";

import { useEffect, type ReactNode } from "react";
import { t } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";

/** Client-side guard: redirects to /login when not authenticated. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) return <p className="text-sm text-muted-foreground">{t("common.loading")}</p>;
  return <>{children}</>;
}
