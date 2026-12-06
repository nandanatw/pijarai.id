"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";

/** Client-side guard: redirects to /login when not authenticated. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!loading) {
      if (!user) router.replace("/login");
      else setChecked(true);
    }
  }, [loading, user, router]);

  if (loading || !checked) return <p className="text-sm text-muted-foreground">Memuat…</p>;
  return <>{children}</>;
}
