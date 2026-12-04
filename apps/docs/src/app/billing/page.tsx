export default function BillingDocsPage() {
  return (
    <article>
      <h1>Billing</h1>
      <p>
        Saldo PijarAI berbasis <strong>token</strong> dengan dua vault terpisah:{" "}
        <strong>Reguler</strong> dan <strong>Premium</strong>. Ini mencerminkan model upstream
        sehingga pemotongan 100% selaras.
      </p>

      <h2>Vault</h2>
      <table>
        <thead>
          <tr>
            <th>Vault</th>
            <th>Model</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Reguler</td>
            <td>Model standar (MiMo, Qwen, DeepSeek)</td>
          </tr>
          <tr>
            <td>Premium</td>
            <td>Model frontier (Claude Sonnet, GPT-6, Gemini High)</td>
          </tr>
        </tbody>
      </table>

      <h2>Rumus debit</h2>
      <pre>
        <code>billed_tokens = ceil((prompt_tokens + completion_tokens) × multiplier)</code>
      </pre>
      <p>
        <code>prompt_tokens</code> mencakup seluruh input termasuk cache read &amp; cache creation;{" "}
        <code>cached_tokens</code> adalah subset.
      </p>

      <h2>Hold &amp; Settle</h2>
      <ol>
        <li>Setiap request melakukan HOLD (pra-otorisasi) sebesar batas atas token.</li>
        <li>Setelah respons selesai, HOLD di-settle dengan pemakaian token sebenarnya.</li>
        <li>Jika gagal sebelum token, HOLD dilepas penuh (debit 0).</li>
      </ol>
    </article>
  );
}
