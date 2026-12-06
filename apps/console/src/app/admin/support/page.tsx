"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { TICKET_STATUSES, ticketStatusVariant } from "@/lib/ticket-meta";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface TicketRow {
  id: string;
  subject: string;
  status: string;
  priority: string;
  createdAt: string;
  messages: Array<{ id: string; authorId: string; body: string; createdAt: string }>;
}

interface Detail {
  id: string;
  subject: string;
  status: string;
  customer: { id: string; email: string; name: string };
  messages: Array<{ id: string; authorId: string; body: string; createdAt: string }>;
}

const STATUSES = TICKET_STATUSES;

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    setError("");
    try {
      setTickets(await api.admin.support());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function open(id: string) {
    try {
      setDetail(await api.admin.supportDetail(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function send() {
    if (!detail) return;
    try {
      await api.admin.replySupport(detail.id, reply);
      setReply("");
      await open(detail.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function setStatus(status: string) {
    if (!detail) return;
    try {
      await api.admin.setTicketStatus(detail.id, status);
      await open(detail.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("adminSupport.title")} subtitle={t("adminSupport.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminSupport.col.subject")}</TableHead>
                <TableHead>{t("adminSupport.col.status")}</TableHead>
                <TableHead>{t("adminSupport.col.priority")}</TableHead>
                <TableHead>{t("adminSupport.col.messages")}</TableHead>
                <TableHead>{t("adminSupport.col.created")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState title={t("adminSupport.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                tickets.map((tk) => (
                  <TableRow key={tk.id} className="cursor-pointer" onClick={() => open(tk.id)}>
                    <TableCell className="font-medium">{tk.subject}</TableCell>
                    <TableCell>
                      <Badge variant={ticketStatusVariant(tk.status)}>{tk.status}</Badge>
                    </TableCell>
                    <TableCell>{tk.priority}</TableCell>
                    <TableCell>{tk.messages.length}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(tk.createdAt).toLocaleDateString("id-ID")}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{detail?.subject}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {detail?.customer.email} · {detail?.status}
          </p>
          <div className="flex max-h-[45vh] flex-col gap-2 overflow-y-auto">
            {detail?.messages.map((m) => (
              <div key={m.id} className="rounded-lg bg-secondary/60 px-3 py-2 text-sm">
                <div className="text-[11px] opacity-70">{m.authorId}</div>
                {m.body}
                <div className="mt-1 text-[11px] opacity-70">
                  {new Date(m.createdAt).toLocaleString("id-ID")}
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              placeholder={t("adminSupport.replyPlaceholder")}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              className="flex-1"
            />
            <Button onClick={send} disabled={!reply}>
              {t("adminSupport.send")}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <Button key={s} variant="outline" size="sm" onClick={() => setStatus(s)}>
                {t("adminSupport.setStatus", { status: s })}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
