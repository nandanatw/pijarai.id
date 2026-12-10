export default function QuickstartPage() {
  return (
    <article>
      <h1>Quickstart</h1>
      <p>PijarAI API kompatibel dengan OpenAI Chat Completions.</p>

      <h2>1. Dapatkan API key</h2>
      <p>
        Buat key di <a href="https://dashboard.pijarai.id/dashboard/keys">PijarAI Console</a>. Key
        mentah hanya ditampilkan sekali.
      </p>

      <h2>2. cURL</h2>
      <pre>
        <code>{`curl https://api.pijarai.id/v1/chat/completions \\
  -H "Authorization: Bearer $PIJARAI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "deepseek-v3",
    "messages": [{"role": "user", "content": "Jelaskan PijarAI singkat."}]
  }'`}</code>
      </pre>

      <h2>3. OpenAI SDK (Node.js)</h2>
      <pre>
        <code>{`import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.PIJARAI_API_KEY,
  baseURL: "https://api.pijarai.id/v1",
});

const stream = await client.chat.completions.create({
  model: "claude-sonnet-4.5",
  messages: [{ role: "user", content: "Halo!" }],
  stream: true,
});

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? "");
}`}</code>
      </pre>

      <h2>4. Streaming</h2>
      <p>
        Set <code>stream: true</code>. Respons berupa SSE; setiap potongan adalah
        <code>data: &#123;...&#125;</code> dan diakhiri <code>data: [DONE]</code>.
      </p>
    </article>
  );
}
