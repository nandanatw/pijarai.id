# Kenyataan Upstream WeizeRouter (temuan resmi)

Ringkasan fakta dari komunikasi dengan admin WeizeRouter (Telegram `@wangweize4`)
dan observasi. Dokumen ini mencegah asumsi salah saat integrasi produksi.

## Apa yang Anda beli (paket reseller)

- **Rp1.000.000 → 100 miliar token Reguler + 100 miliar token Premium** (pool),
  **permanen / tanpa kedaluwarsa**.
- **Claude/frontier "lengkap" hanya dengan paket Rp3.000.000** — paket Rp1jt
  **tidak** membuka model frontier. Tidak bisa dicicil.
- Token masuk ke **akun Anda** (bukan dashboard reseller terpisah). Pesan admin:
  *"Reseler kakak dah aktif, langsung ke portal biasa aja."*

## Yang TIDAK disediakan WeizeRouter (penting)

1. **Tidak ada dashboard reseller terpisah** dengan fitur khusus. Admin:
   *"Di sini tidak ya, silahkan pakek."*
2. **Tidak ada API manajemen reseller** — tidak ada endpoint untuk:
   - buat/rotasi/revoke sub-key per customer,
   - cek saldo/pemakaian via API,
   - dokumentasi endpoint reseller.
3. **Tidak ada "Multi-Tenant Sub-Keys & Limits" yang bisa diakses** meski sempat
   disebut di materi paket. Yang Anda dapat: **1 master key + pool token +
   harga murah + RPM/TPM lebih tinggi**.
4. **Cek saldo = manual** dari bot/portal (Anda sendiri sudah mengonfirmasi ini
   ke admin: *"wajib cek di bot berkala untuk saldo"*).

## Konsekuensi arsitektur (sudah diterapkan di PijarAI)

Karena upstream single-tenant, **semua fitur multi-tenant dibangun di PijarAI**:

| Kebutuhan | WeizeRouter | PijarAI |
|---|---|---|
| Key per customer | ✗ | ✓ API key PijarAI + mirror key 9Router |
| Saldo & tagihan per customer | ✗ | ✓ `TokenVault` + `TokenLedger` |
| Rotasi/revoke/suspend key | ✗ | ✓ `/me/keys`, admin reset-access |
| Rate limit per customer | ✗ | ✓ Redis per key/IP |
| Kuota bulanan | ✗ | ✓ `monthlyTokenQuota` + enforcement 429 |
| Cek sisa pool | manual | ✓ panel "Kuota Upstream" + auto-flag |
| Billing & top-up | ✗ | ✓ Hold/Settle + Tripay |

Model yang benar: **1 master key upstream dipakai bersama**; PijarAI yang menjadi
"reseller layer" yang menegakkan saldo, kuota, dan billing per customer.

## Error upstream yang diketahui

- `wz_engine_busy` / `server_load_busy` / *"Mesin inferensi sedang memproses
  antrean beban tinggi"* → upstream sedang sibuk. **Ditangani** oleh retry+backoff
  di `NineRouterClient` (transient). Tidak ditagihkan bila gagal.
- **402 insufficient balance** → pool habis. Ditandai otomatis (`UpstreamBalance.exhausted`)
  dan tier ditolak (503) sampai admin menandai pulih.

## Yang MASIH perlu dikonfirmasi ke admin (belum dijawab)

1. **Formula debit token** — apakah `debit = total_token × multiplier`?
   Pembulatan? Perlakuan cache read/creation?
2. **Nilai multiplier per model** — meski `/v1/models` melaporkan `multiplier`,
   perlu dipastikan itu angka yang benar-benar dipakai menagih pool.
3. Apakah ada **jalur reseller resmi** (direktori/grub) yang bisa diakses.

Sampai ini dikonfirmasi, PijarAI memakai `ceil((prompt+completion) × multiplier)`
dan **rekonsiliasi** membandingkan dengan `byApiKey` upstream untuk mendeteksi
selisih.

## Rekomendasi operasional

- **Jangan jual ke customer** sebelum status reseller resmi jelas (risiko ban
  permanen sesuai ToS WeizeRouter).
- Catat saldo pool berkala di **Admin → Kuota Upstream** agar sistem bisa
  memantau sisa dan memberi peringatan.
- Pantau **Admin → Overview → Ekonomi** (estimasi biaya upstream & margin).
- Untuk demo/uji tanpa menyentuh akun: set `UPSTREAM_DRIVER=mock`.
