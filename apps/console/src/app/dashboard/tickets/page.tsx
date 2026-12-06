"use client";

import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { TICKET_PRIORITIES, ticketStatusVariant } from "@/lib/ticket-meta";
import { PageHeader, ErrorNote, EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  messageCount: number;
}

interface TicketDetail {
  id: string;
  subject: string;
  status: string;
  messages: Array<{ id: string; mine: boolean; body: string; createdAt: string }>;
}

const PRIORITIES = TICKET_PRIORITIES;

export default function TicketsPage() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState<string>("NORMAL");
  const [active, setActive] = useState<TicketDetail | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setTickets(await api.tickets());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function create() {
    setError("");
    try {
      await api.createTicket(subject, message, priority);
      setSubject("");
      setMessage("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function open(id: string) {
    try {
      setActive(await api.ticket(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function sendReply() {
    if (!active) return;
    try {
      await api.replyTicket(active.id, reply);
      setReply("");
      await open(active.id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("tickets.title")} subtitle={t("tickets.subtitle")} />
      {error && <ErrorNote message={error} />}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("tickets.create")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Input
              placeholder={t("tickets.subjectPlaceholder")}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="min-w-[200px] flex-1"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="h-9 rounded-md border border-border bg-secondary/60 px-3 text-sm text-foreground"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {t(`tickets.priority.${p}`)}
                </option>
              ))}
            </select>
          </div>
          <textarea
            placeholder={t("tickets.messagePlaceholder")}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-border bg-secondary/60 px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
          <Button onClick={create} disabled={!subject || !message} className="self-start">
            <Send className="size-4" />
            {t("tickets.send")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("tickets.col.subject")}</TableHead>
                <TableHead>{t("tickets.col.status")}</TableHead>
                <TableHead>{t("tickets.col.priority")}</TableHead>
                <TableHead>{t("tickets.col.messages")}</TableHead>
                <TableHead>{t("tickets.col.created")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState title={t("tickets.empty")} />
                  </TableCell>
                </TableRow>
              ) : (
                tickets.map((tk) => (
                  <TableRow
                    key={tk.id}
                    className="cursor-pointer"
                    onClick={() => open(tk.id)}
                  >
                    <TableCell className="font-medium">{tk.subject}</TableCell>
                    <TableCell>
                      <Badge variant={ticketStatusVariant(tk.status)}>{tk.status}</Badge>
                    </TableCell>
                    <TableCell>{tk.priority}</TableCell>
                    <TableCell>{tk.messageCount}</TableCell>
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

      <Dialog open={!!active} onOpenChange={(o) => !o && setActive(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{active?.subject}</DialogTitle>
          </DialogHeader>
          <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
            {active?.messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "max-w-[80%] rounded-lg px-3 py-2 text-sm",
                  m.mine
                    ? "self-end bg-primary text-primary-foreground"
                    : "self-start bg-secondary text-secondary-foreground",
                )}
              >
                {m.body}
                <div className="mt-1 text-[11px] opacity-70">
                  {new Date(m.createdAt).toLocaleString("id-ID")}
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              placeholder={t("tickets.replyPlaceholder")}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              className="flex-1"
            />
            <Button onClick={sendReply} disabled={!reply}>
              {t("tickets.reply")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
