"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

/** Client-side guard: requires an authenticated ADMIN, else redirects. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!loading) {
      if (!user) router.replace("/login");
      else if (user.role !== "ADMIN") router.replace("/dashboard");
      else setChecked(true);
    }
  }, [loading, user, router]);

  if (loading || !checked) return <p className="text-sm text-muted-foreground">Memuat…</p>;
  return <>{children}</>;
}
