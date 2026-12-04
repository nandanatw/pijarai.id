export default function DocsHome() {
  return (
    <article>
      <h1>PijarAI API</h1>
      <p>Satu API, Banyak Kemungkinan. PijarAI menyediakan API AI yang kompatibel dengan OpenAI.</p>
      <h2>Base URL</h2>
      <pre>
        <code>https://api.pijarai.id/v1</code>
      </pre>
      <h2>Mulai cepat</h2>
      <pre>
        <code>{`curl https://api.pijarai.id/v1/chat/completions \\
  -H "Authorization: Bearer $PIJARAI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "mimo-7b",
    "messages": [{"role": "user", "content": "Halo!"}],
    "stream": true
  }'`}</code>
      </pre>
      <h2>Panduan</h2>
      <ul>
        <li>
          <a href="/quickstart">Quickstart</a> — cURL &amp; OpenAI SDK
        </li>
        <li>
          <a href="/models">Models</a> — daftar model, tier, konteks
        </li>
        <li>
          <a href="/keys">API Keys</a> — membuat &amp; mengelola key
        </li>
        <li>
          <a href="/billing">Billing</a> — vault token &amp; paket top-up
        </li>
      </ul>
    </article>
  );
}
