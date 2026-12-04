"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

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

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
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
    <div>
      <div className="hero">
        <h1>Support</h1>
        <p>Tiket customer. Balas dan ubah status.</p>
      </div>
      {error && <p style={{ color: "var(--err)" }}>{error}</p>}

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
                  <td>{t.messages.length}</td>
                  <td>{new Date(t.createdAt).toLocaleDateString("id-ID")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {detail && (
        <div className="dialog-backdrop" onClick={() => setDetail(null)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <h3>{detail.subject}</h3>
            <p className="sub">
              {detail.customer.email} · {detail.status}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "12px 0" }}>
              {detail.messages.map((m) => (
                <div key={m.id} style={{ background: "var(--panel-2)", borderRadius: 10, padding: "8px 12px" }}>
                  <div style={{ fontSize: 11, opacity: 0.7 }}>{m.authorId}</div>
                  {m.body}
                  <div style={{ fontSize: 11, opacity: 0.7 }}>
                    {new Date(m.createdAt).toLocaleString("id-ID")}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input
                placeholder="Balas…"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                style={{ flex: 1 }}
              />
              <button onClick={send} disabled={!reply}>
                Kirim
              </button>
            </div>
            <div className="row-actions">
              {["OPEN", "PENDING", "RESOLVED", "CLOSED"].map((s) => (
                <button key={s} className="linklike" onClick={() => setStatus(s)}>
                  Set {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
