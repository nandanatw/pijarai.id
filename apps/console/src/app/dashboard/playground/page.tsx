"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";

interface ModelRow {
  id: string;
  displayName: string;
  tier: string;
}

export default function PlaygroundPage() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [prompt, setPrompt] = useState("Halo PijarAI!");
  const [output, setOutput] = useState("");
  const [usage, setUsage] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .models()
      .then((m) => {
        setModels(m);
        if (m[0]) setModel(m[0].id);
      })
      .catch(() => undefined);
  }, []);

  async function run() {
    setOutput("");
    setUsage("");
    setBusy(true);
    try {
      const res = await fetch(`${api.base}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], stream: true }),
      });
      if (!res.ok || !res.body) {
        setOutput(`Error ${res.status}: ${await res.text()}`);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) setOutput((prev) => prev + delta);
            if (parsed.usage) {
              setUsage(
                `prompt ${parsed.usage.prompt_tokens} · completion ${parsed.usage.completion_tokens} · total ${parsed.usage.total_tokens}`,
              );
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (e) {
      setOutput((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireAuth>
      <div className="hero">
        <h1>Playground</h1>
        <p>Uji model secara streaming. Masukkan API key Anda (dibuat di halaman API Keys).</p>
      </div>
      <div className="card">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName} ({m.tier})
              </option>
            ))}
          </select>
          <input
            style={{ flex: 1, minWidth: 240 }}
            placeholder="pk_live_…"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <button onClick={run} disabled={busy || !apiKey}>
            {busy ? "…" : "Kirim"}
          </button>
        </div>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          style={{ width: "100%" }}
        />
        {usage && <p className="sub">Token: {usage}</p>}
        <pre style={{ marginTop: 16, whiteSpace: "pre-wrap" }}>{output}</pre>
      </div>
    </RequireAuth>
  );
}
