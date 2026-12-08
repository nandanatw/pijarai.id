"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setTokens } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { t } from "@/lib/i18n";

/**
 * Google OAuth landing page. The API redirects here with tokens in the URL
 * fragment (never the query string, so they are not logged server-side). We read
 * the fragment, store the tokens, then hard-navigate to the dashboard so the
 * auth context re-reads the session.
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [error, setError] = useState("");

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    const params = new URLSearchParams(hash);
    const accessToken = params.get("accessToken");
    const refreshToken = params.get("refreshToken");

    if (!accessToken || !refreshToken) {
      setError(t("auth.google.failed"));
      return;
    }
    setTokens(accessToken, refreshToken);
    // Clear the fragment so tokens do not linger in history.
    window.history.replaceState(null, "", "/auth/callback");
    window.location.replace("/dashboard");
  }, []);

  useEffect(() => {
    if (!loading && user && !error) router.replace("/dashboard");
  }, [loading, user, error, router]);

  return (
    <div className="flex min-h-[40vh] items-center justify-center text-center">
      {error ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-destructive">{error}</p>
          <a href="/login" className="text-sm text-primary hover:underline">
            {t("nav.login")}
          </a>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("auth.google.callback")}</p>
      )}
    </div>
  );
}
