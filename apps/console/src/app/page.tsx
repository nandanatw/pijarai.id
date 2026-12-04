export default function HomePage() {
  const docsUrl = process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.pijarai.id";
  return (
    <div className="hero">
      <h1>Satu API, Banyak Kemungkinan.</h1>
      <p>
        PijarAI Console — kelola API key, saldo token Reguler &amp; Premium, usage, dan playground
        dalam satu tempat.
      </p>
      <div className="grid">
        <a className="card" href="/dashboard">
          <h3>Dashboard</h3>
          <p className="sub">Ringkasan saldo token &amp; pemakaian</p>
        </a>
        <a className="card" href="/dashboard/keys">
          <h3>API Keys</h3>
          <p className="sub">Buat, rotasi, cabut key</p>
        </a>
        <a className="card" href="/dashboard/wallet">
          <h3>Wallet</h3>
          <p className="sub">Dua vault token + paket top-up</p>
        </a>
        <a className="card" href="/dashboard/playground">
          <h3>Playground</h3>
          <p className="sub">Coba model secara streaming</p>
        </a>
        <a className="card" href={docsUrl}>
          <h3>Docs</h3>
          <p className="sub">Base URL, cURL, OpenAI SDK</p>
        </a>
      </div>
    </div>
  );
}
