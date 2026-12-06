"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";
import { renderMarkdown } from "@/lib/markdown";
import {
  DEFAULT_PARAMS,
  exportMarkdown,
  loadConversations,
  newId,
  saveConversations,
  titleFrom,
  type ChatMessage,
  type ChatParams,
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
    title: "Percakapan baru",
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

  // Delegate clicks on rendered markdown copy buttons.
  const onMessagesClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains("md-copy")) {
      const code = decodeURIComponent(target.dataset.code ?? "");
      void navigator.clipboard?.writeText(code);
      target.textContent = "Copied!";
      setTimeout(() => (target.textContent = "Copy"), 1200);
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
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    patchActive((c) => ({
      ...c,
      title: c.messages.length === 0 && messages[0] ? titleFrom(messages[0].content) : c.title,
      messages: [
        ...c.messages,
        { id: assistantId, role: "assistant", content: "", model, createdAt: Date.now() },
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

    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]" || data === "") return;
      try {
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
        try { msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg; } catch { /* raw */ }
        upd((m) => ({ ...m, content: msg, error: true }));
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
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        upd((m) => ({ ...m, content: m.content + "\n\n_[dihentikan]_" }));
      } else {
        upd((m) => ({ ...m, content: m.content || (e as Error).message, error: true }));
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
    // Drop the last assistant turn and re-run from the preceding user turn.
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
    const data =
      kind === "md"
        ? exportMarkdown(active)
        : JSON.stringify(active, null, 2);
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
    <RequireAuth>
      <div className="pg-layout">
        <aside className="pg-side">
          <button onClick={newChat} style={{ width: "100%" }}>+ Percakapan baru</button>
          <div className="pg-convos">
            {conversations.map((c) => (
              <div key={c.id} className={`pg-convo ${c.id === activeId ? "active" : ""}`}>
                <button className="pg-convo-open" onClick={() => setActiveId(c.id)}>{c.title}</button>
                <button className="pg-convo-del linklike" onClick={() => deleteChat(c.id)} title="Hapus">×</button>
              </div>
            ))}
          </div>
        </aside>

        <main className="pg-main">
          <div className="pg-toolbar">
            <select
              value={active?.model ?? ""}
              disabled={busy}
              onChange={(e) => patchActive((c) => ({ ...c, model: e.target.value }))}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>{m.displayName} ({m.tier})</option>
              ))}
            </select>
            {tier && <span className={`badge ${tier === "PREMIUM" ? "warn" : "ok"}`}>{tier}</span>}
            <div style={{ flex: 1 }} />
            <button className="linklike" onClick={() => setShowSettings((s) => !s)}>Pengaturan</button>
            <button className="linklike" onClick={() => download("md")} disabled={!active?.messages.length}>Export .md</button>
            <button className="linklike" onClick={() => download("json")} disabled={!active?.messages.length}>Export .json</button>
          </div>

          {showSettings && active && (
            <div className="card pg-settings">
              <label className="pg-field">
                System prompt
                <textarea
                  rows={2}
                  value={active.systemPrompt}
                  onChange={(e) => patchActive((c) => ({ ...c, systemPrompt: e.target.value }))}
                  placeholder="Instruksi untuk model (opsional)"
                />
              </label>
              <div className="pg-params">
                <label className="pg-field">
                  Temperature: {active.params.temperature.toFixed(2)}
                  <input type="range" min={0} max={2} step={0.05}
                    value={active.params.temperature}
                    onChange={(e) => patchActive((c) => ({ ...c, params: { ...c.params, temperature: Number(e.target.value) } }))} />
                </label>
                <label className="pg-field">
                  Top P: {active.params.topP.toFixed(2)}
                  <input type="range" min={0} max={1} step={0.05}
                    value={active.params.topP}
                    onChange={(e) => patchActive((c) => ({ ...c, params: { ...c.params, topP: Number(e.target.value) } }))} />
                </label>
                <label className="pg-field">
                  Max tokens
                  <input type="number" min={16} max={32768}
                    value={active.params.maxTokens}
                    onChange={(e) => patchActive((c) => ({ ...c, params: { ...c.params, maxTokens: Number(e.target.value) } }))} />
                </label>
              </div>
            </div>
          )}

          <div className="pg-messages" ref={scrollRef} onClick={onMessagesClick}>
            {!active?.messages.length && (
              <p className="sub" style={{ textAlign: "center", marginTop: 40 }}>
                Mulai percakapan. Tidak perlu API key — memakai akun Anda.
              </p>
            )}
            {active?.messages.map((m) => (
              <div key={m.id} className={`pg-msg ${m.role} ${m.error ? "err" : ""}`}>
                <div className="pg-avatar">{m.role === "user" ? "You" : "AI"}</div>
                <div className="pg-bubble">
                  {m.reasoning && m.content && (
                    <details className="pg-reasoning">
                      <summary>Proses berpikir</summary>
                      <pre>{m.reasoning}</pre>
                    </details>
                  )}
                  {/* If the model produced only reasoning (no content), show that
                      text. If it produced nothing at all, say so instead of an
                      empty bubble (cx/Codex models often return empty upstream). */}
                  <div
                    className="md"
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(
                        m.content ||
                          m.reasoning ||
                          (m.role === "assistant"
                            ? "_Model tidak mengembalikan teks. Kemungkinan server upstream sedang sibuk — coba lagi atau pilih model lain._"
                            : ""),
                      ),
                    }}
                  />
                  {m.usage && (
                    <div className="pg-usage sub">
                      {m.model} · prompt {m.usage.prompt} · completion {m.usage.completion} · total {m.usage.total}
                    </div>
                  )}
                  <div className="pg-msg-actions">
                    <button className="linklike" onClick={() => void navigator.clipboard?.writeText(m.content)}>Copy</button>
                    {m.role === "user" && <button className="linklike" onClick={() => editUser(m.id)} disabled={busy}>Edit</button>}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="pg-composer">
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
              placeholder="Tulis pesan… (Enter kirim, Shift+Enter baris baru)"
            />
            {busy ? (
              <button onClick={stop}>Stop</button>
            ) : (
              <button onClick={send} disabled={!input.trim() || !active}>Kirim</button>
            )}
            <button className="linklike" onClick={regenerate} disabled={busy || !active?.messages.length}>Regenerate</button>
          </div>
        </main>
      </div>
    </RequireAuth>
  );
}
