# Deploy PijarAI — langkah demi langkah

Panduan ini ditulis agar bisa dilanjutkan dari PC mana saja. Repo:
https://github.com/nandanatw/pijarai.id

## Yang sudah beres

- [x] Kode lengkap + build/typecheck/test hijau.
- [x] Repo GitHub public.
- [x] Skrip otomatis: `scripts/init-env.sh` dan `scripts/deploy.sh`.
- [x] Perbaikan Docker: pnpm 11 `allowBuilds`, Prisma + OpenSSL (Debian slim),
      Corepack non-interaktif.

## Yang masih perlu dilakukan (di VPS)

### 1. Masuk ke VPS

```bash
ssh root@<IP_VPS>
```

### 2. Ambil/refresh kode

```bash
cd /root
# pertama kali:
git clone https://github.com/nandanatw/pijarai.id.git
cd pijarai.id
# kalau sudah ada:
cd /root/pijarai.id && git pull
```

### 3. (Sekali saja) Docker + firewall

```bash
curl -fsSL https://get.docker.com | sh
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
```

### 4. Buat `.env` otomatis

```bash
bash scripts/init-env.sh
```

> Kalau muncul "File .env sudah ada" dan Anda mau mulai bersih:
> `rm .env && bash scripts/init-env.sh`
>
> **Catat password admin** yang ditampilkan di akhir.

### 5. Deploy

```bash
bash scripts/deploy.sh
```

Skrip ini: nyalakan DB → tunggu siap → build image → migrate → seed → nyalakan
semua service (api, worker, console, docs, caddy). Build pertama 5–10 menit.

### 6. DNS Cloudflare

Cloudflare → DNS → Records → tambah 4 record (Type A, Content = IP VPS):

| Type | Name | Proxy |
|---|---|---|
| A | `@` | DNS only |
| A | `api` | DNS only |
| A | `console` | DNS only |
| A | `docs` | DNS only |

Cloudflare → SSL/TLS → mode **Full**.

### Akses staf (berbeda dari akun pelanggan)

Sebelum mengalihkan trafik ke versi ini, siapkan backup database dan akses SSH operator. Tetapkan `STAFF_CONSOLE_ORIGIN=https://dashboard.pijarai.id` dan tambahkan origin tersebut ke `CORS_ORIGINS`. Bangun image baru dan terapkan migrasi terlebih dahulu. Dari root repo di VPS, gunakan image **baru** untuk membuat staf pertama, dengan password baru (minimal 16 karakter), bukan password admin seed:

```bash
read -rsp 'Password baru staf: ' STAFF_PW; echo
printf '%s' "$STAFF_PW" | docker compose --env-file .env -f docker/compose.prod.yml run --rm --no-deps -T api pnpm --filter @pijarai/api staff:provision operator@example.com
unset STAFF_PW
```

Untuk instalasi lama, deploy rutin cukup `bash scripts/deploy.sh`; seed tidak
lagi membuat akun admin. Gunakan `bash scripts/deploy.sh --seed` hanya saat
bootstrap awal bila paket token belum ada.

Ganti `operator@example.com` dengan email staf. Setelah cutover, masuk melalui `https://dashboard.pijarai.id/staff/login`. Identitas admin lama tidak dimigrasikan otomatis dan login pelanggan tidak memberikan akses staf. Uji logout staf dan pastikan akses admin tertutup sementara sesi pelanggan tetap berjalan. Jangan hapus baris pelanggan lama untuk memigrasikan staf.

### 7. Tes

Cek cepat:
```bash
curl https://api.pijarai.id/health/live    # harap: {"ok":true}
```

**Uji pelanggan setelah deploy.** Siapkan akun pelanggan khusus pengujian yang sudah terverifikasi, key milik akun tersebut, dan saldo terbatas. Jangan gunakan akun pelanggan nyata. Pengujian mengirim dua request berbayar kecil; tidak membuat akun, menambah saldo, atau menghapus data.
```bash
cd /root/pijarai.id
export API_BASE_URL=https://api.pijarai.id SMOKE_EMAIL='<email-canary>' SMOKE_MODEL='<id-model-yang-aktif>' SMOKE_TIER=REGULAR
read -rsp 'Password canary: ' SMOKE_PASSWORD; echo
read -rsp 'Key canary: ' SMOKE_API_KEY; echo
export SMOKE_PASSWORD SMOKE_API_KEY
node scripts/smoke-test.mjs
unset SMOKE_PASSWORD SMOKE_API_KEY
```
Exit code 0 hanya jika sesi pelanggan tidak dapat membuka API staf, dua respons selesai, dan kenaikan usage sesuai debit wallet. Biarkan verifikasi email aktif. Jika konfigurasi belum siap, hasilnya tidak lengkap, bukan lulus. Jangan membagikan nilai password atau key.

### 8. Onboarding provider (butuh akses reseller WeizeRouter)

Login admin → **Admin → Providers** → isi master key REGULAR & PREMIUM →
**Daftarkan ke 9Router** → **Admin → Models → Sinkron**.

## Perintah harian

```bash
docker compose --env-file .env -f docker/compose.prod.yml ps        # status
docker compose --env-file .env -f docker/compose.prod.yml logs -f api
docker compose --env-file .env -f docker/compose.prod.yml down      # matikan
```

## Kalau ada error

| Error | Solusi |
|---|---|
| `ERR_PNPM_IGNORED_BUILDS` | Sudah diperbaiki (pnpm `allowBuilds`); pastikan `git pull`. |
| Prisma `Unexpected token 'E'` / libssl | Sudah diperbaiki (base image Debian slim); `git pull` lalu deploy ulang. |
| Corepack "Do you want to continue?" | Sudah diperbaiki (`COREPACK_ENABLE_DOWNLOAD_PROMPT=0`). |
| Variable `.env` kosong | Jalankan `bash scripts/deploy.sh` (memakai `--env-file .env`). |
| `curl` gagal | DNS belum menyebar (tunggu 5 menit) atau port 80/443 tertutup. |

Dokumentasi lebih detail: `docs/DEPLOY-CLOUDFLARE.md`, `docs/GO-LIVE-RUNBOOK.md`,
`docs/SECURITY-AUDIT.md`.
