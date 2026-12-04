export default function KeysDocsPage() {
  return (
    <article>
      <h1>API Keys</h1>
      <p>
        Setiap key mewakili satu customer. Key disimpan dalam bentuk hash; nilai mentah hanya
        ditampilkan sekali saat dibuat.
      </p>
      <h2>Format</h2>
      <pre>
        <code>pk_live_&lt;64 hex&gt;</code>
      </pre>
      <h2>Rotasi</h2>
      <p>
        Rotasi membuat key baru lalu mencabut key lama. Perbarui aplikasi Anda segera setelah
        rotasi.
      </p>
      <h2>Status</h2>
      <table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Perilaku</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>ACTIVE</td>
            <td>Dapat digunakan.</td>
          </tr>
          <tr>
            <td>SUSPENDED</td>
            <td>Ditolak sementara (403).</td>
          </tr>
          <tr>
            <td>REVOKED</td>
            <td>Ditolak permanen (401).</td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}
