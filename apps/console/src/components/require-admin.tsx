"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, STAFF_EXPIRED } from "@/lib/api";
import { AdminShell } from "@/components/app-shell";
import { t } from "@/lib/i18n";

/** Client-side guard: requires an authenticated ADMIN, else redirects. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

useEffect(() => {
    let generation = 0;
    const deny = () => {
      ++generation;
      setEmail(null);
      router.replace("/staff/login");
    };
    // Re-validate the session WITHOUT clearing email first. Clearing it on every
    // check made the page blank out whenever the tab regained focus (the exact
    // "blink + data lost" the admin was seeing). Keep showing the previous valid
    // identity until this check confirms a problem.
    const check = async () => {
      const current = ++generation;
      setFailed(false);
      try {
        const staff = await api.staff.me();
        if (current !== generation) return;
        if (!staff.email || staff.role !== "ADMIN" || staff.status !== "ACTIVE") deny();
        else setEmail(staff.email);
      } catch (error) {
        if (current !== generation) return;
        if (error instanceof ApiError && [401, 403].includes(error.status)) deny();
        else setFailed(true);
      }
    };
    void check();
    window.addEventListener(STAFF_EXPIRED, deny);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      ++generation;
      window.removeEventListener(STAFF_EXPIRED, deny);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [router, attempt]);

  if (failed) return <p role="alert">{t("staff.checkError")} <button onClick={() => setAttempt(a => a + 1)}>{t("common.retry")}</button></p>;
  if (!email) return <p role="status">{t("common.loading")}</p>;
  return <AdminShell email={email}>{children}</AdminShell>;
}
