"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";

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

export default function TicketsPage() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState("NORMAL");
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
    <RequireAuth>
      <div className="hero">
        <h1>Support</h1>
        <p>Buat tiket dan berkomunikasi dengan tim PijarAI.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Buat Tiket</h3>
        <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
          <input
            placeholder="Subjek"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            style={{ flex: 1, minWidth: 200 }}
          />
          <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="LOW">Low</option>
            <option value="NORMAL">Normal</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </select>
        </div>
        <textarea
          placeholder="Jelaskan masalah Anda…"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          style={{ width: "100%" }}
        />
        <button style={{ marginTop: 8 }} onClick={create} disabled={!subject || !message}>
          Kirim Tiket
        </button>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <table>
          <thead>
            <tr>
              <th>Subjek</th>
              <th>Status</th>
              <th>Prioritas</th>
              <th>Pesan</th>
              <th>Dibuat</th>
            </tr>
          </thead>
          <tbody>
            {tickets.length === 0 ? (
              <tr>
                <td colSpan={5} className="sub">
                  Belum ada tiket.
                </td>
              </tr>
            ) : (
              tickets.map((t) => (
                <tr key={t.id} style={{ cursor: "pointer" }} onClick={() => open(t.id)}>
                  <td>{t.subject}</td>
                  <td>
                    <span className={`badge ${t.status === "CLOSED" ? "warn" : "ok"}`}>{t.status}</span>
                  </td>
                  <td>{t.priority}</td>
                  <td>{t.messageCount}</td>
                  <td>{new Date(t.createdAt).toLocaleDateString("id-ID")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {active && (
        <div className="card">
          <h3>{active.subject}</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "12px 0" }}>
            {active.messages.map((m) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.mine ? "flex-end" : "flex-start",
                  background: m.mine ? "var(--accent-2)" : "var(--panel-2)",
                  color: m.mine ? "#fff" : "var(--fg)",
                  borderRadius: 10,
                  padding: "8px 12px",
                  maxWidth: "80%",
                }}
              >
                {m.body}
                <div style={{ fontSize: 11, opacity: 0.7 }}>
                  {new Date(m.createdAt).toLocaleString("id-ID")}
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              placeholder="Balas…"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              style={{ flex: 1 }}
            />
            <button onClick={sendReply} disabled={!reply}>
              Kirim
            </button>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
