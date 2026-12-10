"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface SessionRow {
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export default function AdminSecurityPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setSessions(await api.staff.sessions());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function revokeOthers() {
    if (!window.confirm(t("adminSecurity.revokeOthersConfirm"))) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.staff.revokeOtherSessions();
      setNotice(t("adminSecurity.revokedCount", { count: String(result.revoked) }));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revokeAll() {
    if (!window.confirm(t("adminSecurity.revokeAllConfirm"))) return;
    setBusy(true);
    setError("");
    try {
      await api.staff.revokeAllSessions();
      router.replace("/staff/login");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminSecurity.title")} subtitle={t("adminSecurity.subtitle")} />
      {error && <ErrorNote message={error} />}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">{t("adminSecurity.sessionsTitle")}</CardTitle>
          <div className="flex gap-2">
            <Button variant="outline" onClick={revokeOthers} disabled={busy}>
              {t("adminSecurity.revokeOthers")}
            </Button>
            <Button variant="destructive" onClick={revokeAll} disabled={busy}>
              {t("adminSecurity.revokeAll")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminSecurity.col.created")}</TableHead>
                <TableHead>{t("adminSecurity.col.expires")}</TableHead>
                <TableHead>{t("adminSecurity.col.current")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={3}><span role="status">{t("common.loading")}</span></TableCell>
                </TableRow>
              ) : sessions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3}><EmptyState /></TableCell>
                </TableRow>
              ) : (
                sessions.map((session) => (
                  <TableRow key={`${session.createdAt}-${session.expiresAt}`}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {new Date(session.createdAt).toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {new Date(session.expiresAt).toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell>
                      <Badge variant={session.current ? "success" : "secondary"}>
                        {session.current ? t("adminSecurity.currentYes") : t("adminSecurity.currentNo")}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
