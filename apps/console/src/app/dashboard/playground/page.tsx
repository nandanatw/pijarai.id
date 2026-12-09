"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Square,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { renderMarkdown } from "@/lib/markdown";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_PARAMS,
  exportMarkdown,
  loadConversations,
  newId,
  saveConversations,
  titleFrom,
  type ChatMessage,
  type Conversation,
} from "@/lib/chat-store";

interface ModelRow {
  id: string;
  displayName: string;
  tier: string;
}

function emptyConversation(model: string): Conversation {
  return {
    id: newId(),
    title: t("playground.untitled"),
    model,
    systemPrompt: "",
    params: { ...DEFAULT_PARAMS },
    messages: [],
    updatedAt: Date.now(),
  };
}

export default function PlaygroundPage() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [showSettings, setShowSettings] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const active = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  useEffect(() => {
    api
      .models()
      .then((m) => {
        setModels(m);
        const stored = loadConversations();
        if (stored.length > 0) {
          setConversations(stored);
          setActiveId(stored[0]!.id);
        } else if (m[0]) {
          const c = emptyConversation(m[0].id);
          setConversations([c]);
          setActiveId(c.id);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (conversations.length > 0) saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active?.messages]);

  // Delegate clicks on rendered markdown copy buttons (data-code contract).
  const onMessagesClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains("md-copy")) {
      const code = decodeURIComponent(target.dataset.code ?? "");
      void navigator.clipboard?.writeText(code);
      target.textContent = t("common.copied");
      setTimeout(() => (target.textContent = t("common.copy")), 1200);
    }
  }, []);

  function patchActive(update: (c: Conversation) => Conversation) {
    setConversations((prev) => prev.map((c) => (c.id === activeId ? update(c) : c)));
  }

  function newChat() {
    const model = active?.model ?? models[0]?.id ?? "";
    const c = emptyConversation(model);
    setConversations((prev) => [c, ...prev]);
    setActiveId(c.id);
  }

  function deleteChat(id: string) {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (id === activeId && next[0]) setActiveId(next[0].id);
      return next;
    });
  }

  async function stream(messages: ChatMessage[]) {
    if (!active) return;
    const model = active.model;
    const params = active.params;
    const assistantId = newId();
    const history = [
      ...(active.systemPrompt.trim() ? [{ role: "system" as const, content: active.systemPrompt.trim() }] : []),
      ...messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
    ];

    patchActive((c) => ({
      ...c,
      title: c.messages.length === 0 && messages[0] ? titleFrom(messages[0].content) : c.title,
      messages: [
        ...c.messages,
        { id: assistantId, role: "assistant", content: "", streaming: true, model, createdAt: Date.now() },
      ],
      updatedAt: Date.now(),
    }));

    const controller = new AbortController();
    abortRef.current = controller;
    busyRef.current = true;
    setBusy(true);

    const upd = (fn: (m: ChatMessage) => ChatMessage) =>
      patchActive((c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id === assistantId ? fn(m) : m)),
      }));

    let eventName = "";
    let settled = false;
    let finished = false;
    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) {
        eventName = "";
        return;
      }
      if (trimmed.startsWith("event:")) {
        eventName = trimmed.slice(6).trim();
        return;
      }
      if (!trimmed.startsWith("data:")) return;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") {
        finished = true;
        return;
      }
      if (!data) return;
      try {
        if (eventName === "pijarai.billing") {
          const billing = JSON.parse(data) as NonNullable<ChatMessage["billing"]>;
          if (typeof billing.requestId === "string" && typeof billing.estimated === "boolean" &&
            [billing.promptTokens, billing.completionTokens, billing.debitedTokens]
              .every((value) => Number.isSafeInteger(value) && value >= 0) &&
            Number.isFinite(billing.multiplier) && billing.multiplier > 0) {
            settled = true;
            upd((m) => ({ ...m, billing }));
          }
          return;
        }
        const parsed = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string; reasoning_content?: string; reasoning?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
        };
        const delta = parsed.choices?.[0]?.delta;
        if (delta?.content) upd((m) => ({ ...m, content: m.content + delta.content }));
        // Different upstreams use `reasoning_content` or `reasoning`.
        const reasoning = delta?.reasoning_content ?? delta?.reasoning;
        if (reasoning) upd((m) => ({ ...m, reasoning: (m.reasoning ?? "") + reasoning }));
        if (parsed.usage) {
          upd((m) => ({
            ...m,
            usage: {
              prompt: parsed.usage!.prompt_tokens ?? 0,
              completion: parsed.usage!.completion_tokens ?? 0,
              total: parsed.usage!.total_tokens ?? 0,
            },
          }));
        }
      } catch {
        // ignore non-JSON keepalive lines
      }
    };

    try {
      const res = await api.authFetch("/v1/playground/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: history,
          stream: true,
          temperature: params.temperature,
          top_p: params.topP,
          max_tokens: params.maxTokens,
        }),
      });
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        let msg = `Error ${res.status}`;
        try {
          msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg;
        } catch {
          /* raw */
        }
        upd((m) => ({ ...m, content: msg, error: true, streaming: false }));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n");
        buffer = parts.pop() ?? "";
        for (const line of parts) handleLine(line);
      }
      // Flush any trailing line not terminated by a newline.
      if (buffer) handleLine(buffer);
      upd((m) => ({
        ...m,
        streaming: false,
        ...(!settled || !finished ? {
          error: true,
          content: `${m.content}${m.content ? "\n\n" : ""}${t("playground.incompleteReply")}`,
        } : {}),
      }));
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        upd((m) => ({ ...m, content: m.content + t("playground.stopped"), streaming: false }));
      } else {
        upd((m) => ({ ...m, content: m.content || (e as Error).message, error: true, streaming: false }));
      }
    } finally {
      abortRef.current = null;
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function send() {
    if (!active || !input.trim() || busyRef.current) return;
    const userMsg: ChatMessage = { id: newId(), role: "user", content: input.trim(), createdAt: Date.now() };
    patchActive((c) => ({ ...c, messages: [...c.messages, userMsg] }));
    setInput("");
    const next = [...active.messages, userMsg];
    await stream(next);
  }

  async function regenerate() {
    if (!active || busyRef.current) return;
    const msgs = [...active.messages];
    while (msgs.length && msgs[msgs.length - 1]!.role === "assistant") msgs.pop();
    if (!msgs.length) return;
    patchActive((c) => ({ ...c, messages: msgs }));
    await stream(msgs);
  }

  function editUser(id: string) {
    if (!active || busy) return;
    const idx = active.messages.findIndex((m) => m.id === id);
    if (idx < 0) return;
    const target = active.messages[idx]!;
    setInput(target.content);
    patchActive((c) => ({ ...c, messages: c.messages.slice(0, idx) }));
  }

  function stop() {
    abortRef.current?.abort();
  }

  function download(kind: "md" | "json") {
    if (!active) return;
    const data = kind === "md" ? exportMarkdown(active) : JSON.stringify(active, null, 2);
    const blob = new Blob([data], { type: kind === "md" ? "text/markdown" : "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${active.title.replace(/\s+/g, "-").slice(0, 40) || "chat"}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const tier = models.find((m) => m.id === active?.model)?.tier;

  return (
    <div className="grid gap-4 lg:grid-cols-[240px_1fr] lg:h-[calc(100vh-9.5rem)] lg:min-h-[520px]">
      {/* Conversation list */}
      <aside className="flex max-h-[200px] flex-col gap-2 overflow-hidden rounded-xl border border-border bg-card p-3 lg:max-h-none">
        <Button onClick={newChat} className="w-full justify-start">
          <Plus className="size-4" />
          {t("playground.newChat")}
        </Button>
        <div className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {conversations.map((c) => (
            <div
              key={c.id}
              className={cn(
                "group flex items-center rounded-md",
                c.id === activeId ? "bg-secondary" : "hover:bg-secondary/50",
              )}
            >
              <button
                type="button"
                onClick={() => setActiveId(c.id)}
                className={cn(
                  "flex-1 truncate px-2 py-1.5 text-left text-[13px]",
                  c.id === activeId ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
                )}
              >
                {c.title}
              </button>
              <button
                type="button"
                onClick={() => deleteChat(c.id)}
                title={t("playground.deleteChat")}
                aria-label={t("playground.deleteChat")}
                className="px-2 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* Main chat */}
      <main className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
          <select
            value={active?.model ?? ""}
            disabled={busy}
            onChange={(e) => patchActive((c) => ({ ...c, model: e.target.value }))}
            className="h-9 max-w-full rounded-md border border-border bg-secondary/60 px-2 text-sm text-foreground"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName} ({m.tier})
              </option>
            ))}
          </select>
          {tier && <Badge variant={tier === "PREMIUM" ? "warning" : "success"}>{tier}</Badge>}
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setShowSettings((s) => !s)}>
              <Settings2 className="size-4" />
              <span className="hidden sm:inline">{t("playground.settings")}</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => download("md")} disabled={!active?.messages.length}>
              <Download className="size-4" />
              {t("playground.exportMd")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => download("json")} disabled={!active?.messages.length}>
              <Download className="size-4" />
              {t("playground.exportJson")}
            </Button>
          </div>
        </div>

        {showSettings && active && (
          <div className="border-b border-border bg-secondary/20 px-4 py-3">
            <label className="mb-3 block text-[13px] text-muted-foreground">
              {t("playground.systemPrompt")}
              <textarea
                rows={2}
                value={active.systemPrompt}
                onChange={(e) => patchActive((c) => ({ ...c, systemPrompt: e.target.value }))}
                placeholder={t("playground.systemPromptPlaceholder")}
                className="mt-1 w-full rounded-md border border-border bg-secondary/60 px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block text-[13px] text-muted-foreground">
                {t("playground.temperature", { value: active.params.temperature.toFixed(2) })}
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={active.params.temperature}
                  onChange={(e) =>
                    patchActive((c) => ({ ...c, params: { ...c.params, temperature: Number(e.target.value) } }))
                  }
                  className="mt-2 w-full"
                />
              </label>
              <label className="block text-[13px] text-muted-foreground">
                {t("playground.topP", { value: active.params.topP.toFixed(2) })}
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={active.params.topP}
                  onChange={(e) =>
                    patchActive((c) => ({ ...c, params: { ...c.params, topP: Number(e.target.value) } }))
                  }
                  className="mt-2 w-full"
                />
              </label>
              <label className="block text-[13px] text-muted-foreground">
                {t("playground.maxTokens")}
                <input
                  type="number"
                  min={16}
                  max={32768}
                  value={active.params.maxTokens}
                  onChange={(e) =>
                    patchActive((c) => ({ ...c, params: { ...c.params, maxTokens: Number(e.target.value) } }))
                  }
                  className="mt-2 w-full rounded-md border border-border bg-secondary/60 px-2 py-1.5 text-sm text-foreground"
                />
              </label>
            </div>
          </div>
        )}

        <div
          ref={scrollRef}
          onClick={onMessagesClick}
          className="flex flex-1 flex-col gap-4 overflow-y-auto p-4"
        >
          {!active?.messages.length && (
            <p className="mx-auto mt-10 max-w-sm text-center text-sm text-muted-foreground">
              {t("playground.empty")}
            </p>
          )}
          {active?.messages.map((m) => (
            <div
              key={m.id}
              className={cn("group flex items-start gap-2.5", m.role === "user" && "flex-row-reverse")}
            >
              <div
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  m.role === "assistant"
                    ? "bg-gradient-to-br from-brand to-brand-2 text-brand-foreground"
                    : "bg-secondary text-muted-foreground",
                )}
              >
                {m.role === "user" ? t("playground.roleYou") : t("playground.roleAi")}
              </div>
              <div
                className={cn(
                  "max-w-[78%] rounded-xl border px-3 py-2 text-sm leading-relaxed break-words",
                  m.role === "user" ? "bg-[#223055]" : "bg-secondary/60",
                  m.error ? "border-destructive text-destructive" : "border-border",
                )}
              >
                {m.reasoning && m.content && (
                  <details className="mb-2 text-xs text-muted-foreground">
                    <summary className="cursor-pointer">{t("playground.thinking")}</summary>
                    <pre className="mt-1.5 whitespace-pre-wrap rounded-md bg-background p-2">{m.reasoning}</pre>
                  </details>
                )}
                {/* If the model produced only reasoning (no content), show that
                    text. If it produced nothing at all and the turn finished, say
                    so instead of an empty bubble (cx/Codex models often return
                    empty upstream). While streaming, keep it empty. */}
                <div
                  className="md"
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdown(
                      m.content ||
                        m.reasoning ||
                        (m.role === "assistant" && !m.streaming ? t("playground.emptyReply") : ""),
                    ),
                  }}
                />
                {(m.billing || m.usage) && (
                  <div className="mt-1.5 border-t border-border pt-1.5 text-[11px] text-muted-foreground">
                    {t(m.billing?.estimated ? "playground.estimatedUsage" : "playground.usage", {
                      model: m.model ?? "",
                      prompt: m.billing?.promptTokens ?? m.usage?.prompt ?? 0,
                      completion: m.billing?.completionTokens ?? m.usage?.completion ?? 0,
                      total: m.billing
                        ? m.billing.promptTokens + m.billing.completionTokens
                        : m.usage?.total ?? 0,
                    })}
                    <div>
                      {m.billing ? t("playground.billing", {
                        debited: m.billing.debitedTokens,
                        multiplier: m.billing.multiplier,
                      }) : t("playground.billingUnavailable")}
                    </div>
                  </div>
                )}
                <div className="mt-1.5 flex gap-2.5 text-xs opacity-0 transition-opacity group-hover:opacity-100">
                  {m.content && (
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => void navigator.clipboard?.writeText(m.content)}
                    >
                      {t("playground.copy")}
                    </button>
                  )}
                  {m.role === "user" && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-50"
                      onClick={() => editUser(m.id)}
                      disabled={busy}
                    >
                      <Pencil className="size-3" />
                      {t("playground.edit")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-end gap-2 border-t border-border px-3 py-3">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={2}
            placeholder={t("playground.inputPlaceholder")}
            className="min-h-[2.5rem] flex-1 resize-none rounded-md border border-border bg-secondary/60 px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
          {busy ? (
            <Button variant="destructive" onClick={stop}>
              <Square className="size-4" />
              {t("playground.stop")}
            </Button>
          ) : (
            <Button onClick={send} disabled={!input.trim() || !active}>
              <Send className="size-4" />
              {t("playground.send")}
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={regenerate}
            disabled={busy || !active?.messages.length}
          >
            <RefreshCw className="size-4" />
            <span className="hidden sm:inline">{t("playground.regenerate")}</span>
          </Button>
        </div>
      </main>
    </div>
  );
}
