export const dynamic = "force-dynamic";

interface ModelRow {
  id: string;
  provider: string;
  pijarai?: { tier: string; display_name: string; context_window: number | null };
}

async function fetchModels(): Promise<ModelRow[]> {
  const base = process.env.API_BASE_URL ?? "http://localhost:3001";
  try {
    const res = await fetch(`${base}/v1/models`, { cache: "no-store" });
    if (!res.ok) return [];
    const payload = (await res.json()) as { data?: ModelRow[] };
    return payload.data ?? [];
  } catch {
    return [];
  }
}

export default async function ModelsPage() {
  const models = await fetchModels();
  return (
    <article>
      <h1>Models</h1>
      <p>Daftar model tersedia. Tier menentukan vault token yang didebit (Reguler/Premium).</p>
      <table>
        <thead>
          <tr>
            <th>Model ID</th>
            <th>Provider</th>
            <th>Tier</th>
            <th>Konteks</th>
          </tr>
        </thead>
        <tbody>
          {models.length === 0 ? (
            <tr>
              <td colSpan={4}>Belum ada model (API offline atau belum di-sync).</td>
            </tr>
          ) : (
            models.map((m) => (
              <tr key={m.id}>
                <td>
                  <code>{m.id}</code>
                </td>
                <td>{m.provider}</td>
                <td>{m.pijarai?.tier ?? "-"}</td>
                <td>{m.pijarai?.context_window?.toLocaleString("id-ID") ?? "-"}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </article>
  );
}
