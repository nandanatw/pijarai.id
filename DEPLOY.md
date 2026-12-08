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

### 7. Tes

Cek cepat:
```bash
curl https://api.pijarai.id/health/live    # harap: {"ok":true}
```

**Smoke test otomatis** (uji alur penuh: login, registrasi, top-up, key, gateway
stream & non-stream, billing, usage, admin):
```bash
cd /root/pijarai.id
API_BASE_URL=http://localhost:3001 \
ADMIN_EMAIL=admin@pijarai.id \
ADMIN_PASSWORD='<SEED_ADMIN_PASSWORD dari .env>' \
node scripts/smoke-test.mjs
```
Hasil: daftar `PASS`/`FAIL` per langkah + ringkasan. Exit code 0 = semua lulus.

> Kalau `EMAIL_REQUIRE_VERIFICATION=true`, smoke test login customer akan
> di-SKIP (email belum diverifikasi). Untuk uji penuh, set
> `EMAIL_REQUIRE_VERIFICATION=false` sementara di `.env`, restart API, lalu
> jalankan lagi.

Browser: **https://console.pijarai.id** → login `admin@pijarai.id` + password
yang dicatat di langkah 4.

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
