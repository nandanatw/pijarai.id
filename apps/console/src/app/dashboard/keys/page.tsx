"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  status: string;
  createdAt: string;
}

export default function KeysPage() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function refresh() {
    try {
      setKeys(await api.keys());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function create() {
    setError("");
    setCreated(null);
    setBusy(true);
    try {
      const res = await api.createKey(name || "default");
      setCreated(res.key);
      setName("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rotate(id: string) {
    setError("");
    try {
      const res = await api.rotateKey(id);
      setCreated(res.key);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function revoke(id: string) {
    setError("");
    try {
      await api.revokeKey(id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function copyKey() {
    if (!created) return;
    await navigator.clipboard?.writeText(created);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("keys.title")} subtitle={t("keys.subtitle")} />
      {error && <ErrorNote message={error} />}

      {created && (
        <Card className="border-success/40">
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-success">{t("keys.newKey")}</span>
              <Button variant="outline" size="sm" onClick={copyKey}>
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? t("common.copied") : t("common.copy")}
              </Button>
            </div>
            <code className="break-all rounded-md bg-secondary/60 p-3 font-mono text-sm text-foreground">
              {created}
            </code>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="flex flex-wrap gap-2">
          <Input
            placeholder={t("keys.namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="max-w-xs"
          />
          <Button onClick={create} disabled={busy}>
            <Plus className="size-4" />
            {t("keys.create")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("keys.col.name")}</TableHead>
                <TableHead>{t("keys.col.prefix")}</TableHead>
                <TableHead>{t("keys.col.status")}</TableHead>
                <TableHead>{t("keys.col.created")}</TableHead>
                <TableHead className="text-right">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState title={t("keys.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                keys.map((k) => (
                  <TableRow key={k.id}>
                    <TableCell className="font-medium">{k.name}</TableCell>
                    <TableCell>
                      <code className="text-xs text-muted-foreground">
                        {k.prefix}…{k.last4}
                      </code>
                    </TableCell>
                    <TableCell>
                      <Badge variant={k.status === "ACTIVE" ? "success" : "warning"}>{k.status}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(k.createdAt).toLocaleDateString("id-ID")}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => rotate(k.id)}>
                          <RefreshCw className="size-4" />
                          {t("keys.rotate")}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => revoke(k.id)}>
                          <Trash2 className="size-4 text-destructive" />
                          {t("keys.revoke")}
                        </Button>
                      </div>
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
