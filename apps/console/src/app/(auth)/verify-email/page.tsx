"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function VerifyInner() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"idle" | "ok" | "error">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setMessage(t("auth.verify.missing"));
      return;
    }
    api
      .verifyEmail(token)
      .then((data) => {
        setState("ok");
        setMessage(t("auth.verify.success", { email: data.email }));
      })
      .catch((e) => {
        setState("error");
        setMessage((e as Error).message || t("auth.verify.failed"));
      });
  }, [token]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{t("auth.verify.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state === "idle" && <p className="text-sm text-muted-foreground">{t("auth.verify.verifying")}</p>}
        {state === "ok" && <p className="text-sm text-success" role="status">{message}</p>}
        {state === "error" && <p className="text-sm text-destructive" role="alert">{message}</p>}
        <a href="/login" className="text-sm text-primary hover:underline">
          {t("auth.verify.goLogin")}
        </a>
      </CardContent>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("common.loading")}</p>}>
      <VerifyInner />
    </Suspense>
  );
}
