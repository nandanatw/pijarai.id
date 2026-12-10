# Deploy ke VPS + Cloudflare

Panduan menghubungkan domain (Cloudflare) ke VPS yang sudah aktif. Dua jalur:
**A) DNS-only (grey cloud)** — Caddy urus Let's Encrypt otomatis, paling simpel.
**B) Cloudflare proxied (orange cloud)** — pakai Cloudflare Origin Certificate.

Rekomendasi: mulai dengan **A** untuk verifikasi, lalu pindah ke **B** bila mau
proteksi DDoS/WAF Cloudflare.

---

## 0. Prasyarat di VPS

- Ubuntu 22.04/24.04, IP publik (mis. `203.0.113.10`).
- Docker + Compose v2:
  ```bash
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker $USER   # lalu logout/login
  ```
- Firewall: buka 22, 80, 443.
  ```bash
  sudo ufw allow 22,80,443/tcp && sudo ufw enable
  ```
- Git + ambil kode:
  ```bash
  sudo apt-get install -y git
  git clone https://github.com/nandanatw/pijarai.id.git
  cd pijarai.id
  ```

---

## 1. Cloudflare DNS

Cloudflare → domain `pijarai.id` → **DNS → Records**, tambahkan (A record → IP VPS):

| Type | Name    | Content      | Proxy                          |
|------|---------|--------------|--------------------------------|
| A    | `@`     | `<IP_VPS>`   | A: DNS only · B: Proxied       |
| A    | `api`   | `<IP_VPS>`   | A: DNS only · B: Proxied       |
| A    | `console` | `<IP_VPS>` | A: DNS only · B: Proxied       |
| A    | `docs`  | `<IP_VPS>`   | A: DNS only · B: Proxied       |

Catatan SSL/TLS mode:
- Jalur **A (grey)**: Cloudflare SSL/TLS → **Full** atau **Full (strict)** setelah
  Caddy menerbitkan sertifikat LE.
- Jalur **B (orange)**: Cloudflare SSL/TLS → **Full (strict)** (wajib, karena
  origin memakai Origin Certificate).

---

## 2. Jalur A — DNS-only (paling cepat)

```bash
cp .env.example .env
nano .env
```
Isi minimal (lihat `docs/GO-LIVE-RUNBOOK.md` untuk daftar lengkap):
- `POSTGRES_PASSWORD`
- `ENCRYPTION_KEY` → `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
- `CORS_ORIGINS=https://dashboard.pijarai.id`
- `NINEROUTER_API_KEY_SECRET`, `NINEROUTER_INITIAL_PASSWORD`, `NINEROUTER_JWT_SECRET`,
  `NINEROUTER_MACHINE_ID_SALT`, `NINEROUTER_IMAGE`
- `SEED_ADMIN_PASSWORD`, `GRAFANA_ADMIN_PASSWORD`
- `EMAIL_REQUIRE_VERIFICATION=true`, `BREVO_API_KEY`

Caddyfile default sudah benar (LE otomatis). Jalankan:
```bash
docker compose -f docker/compose.prod.yml up -d postgres redis nine-router
docker compose -f docker/compose.prod.yml run --rm api \
  sh -lc "pnpm --filter @pijarai/api prisma:deploy && pnpm --filter @pijarai/api prisma:seed"
docker compose -f docker/compose.prod.yml up -d
```
Tunggu ~30–60 detik sampai Caddy menerbitkan sertifikat. Uji:
```bash
curl -s https://api.pijarai.id/health/live      # {"ok":true}
```

---

## 3. Jalur B — Cloudflare proxied (orange cloud)

1. Cloudflare → **SSL/TLS → Origin Server → Create Certificate**:
   hostnames `pijarai.id, *.pijarai.id`, validity 15 tahun. Salin cert & key.
2. Simpan di VPS:
   ```bash
   mkdir -p docker/certs
   nano docker/certs/origin.pem       # paste certificate
   nano docker/certs/origin-key.pem   # paste private key
   chmod 600 docker/certs/origin-key.pem
   ```
3. Edit `docker/compose.prod.yml`, pada service `caddy` aktifkan mount varian
   Cloudflare (comment/uncomment):
   ```yaml
   - ./Caddyfile.cloudflare:/etc/caddy/Caddyfile:ro
   - ./certs:/etc/caddy/certs:ro
   # - ./Caddyfile:/etc/caddy/Caddyfile:ro
   ```
4. Pastikan Cloudflare SSL/TLS = **Full (strict)**, lalu:
   ```bash
   docker compose -f docker/compose.prod.yml up -d caddy
   ```

> Jangan aktifkan "Universal SSL" saja sambil memakai Full (strict) tanpa Origin
> Cert — koneksi Cloudflare→origin akan gagal TLS.

---

## 4. Onboarding setelah API hidup

1. Buka `https://dashboard.pijarai.id`, login admin (dari `SEED_ADMIN_PASSWORD`).
2. **Admin → Providers**: isi master key WeizeRouter REGULAR & PREMIUM → **Daftarkan ke 9Router**.
3. **Admin → Models → Sinkron**: tarik katalog model live, set tier + multiplier.
4. Buat customer tes, top-up (Tripay sandbox), panggil `/v1/chat/completions`.

---

## 5. Verifikasi & troubleshooting

| Cek | Perintah |
|-----|----------|
| Container hidup | `docker compose -f docker/compose.prod.yml ps` |
| Log Caddy (TLS) | `docker compose -f docker/compose.prod.yml logs -f caddy` |
| Log API | `docker compose -f docker/compose.prod.yml logs -f api` |
| Health | `curl -s https://api.pijarai.id/health` |
| Metrics | `docker compose ... exec caddy wget -qO- http://api:3001/metrics \| head` |

Masalah umum:
- **TLS gagal (jalur A)**: pastikan port 80/443 terbuka & DNS sudah mengarah ke IP VPS
  (`dig +short api.pijarai.id`).
- **525/526 (jalur B)**: Origin Cert belum ter-mount atau SSL mode bukan Full (strict).
- **CORS error di console**: set `CORS_ORIGINS=https://dashboard.pijarai.id` lalu
  `docker compose ... up -d api`.
- **9Router tak terhubung**: `NINEROUTER_MACHINE_ID_SALT` harus sama antara `.env`
  PijarAI dan container 9Router.

---

## 6. Update aplikasi

```bash
git pull
docker compose -f docker/compose.prod.yml build api console docs
docker compose -f docker/compose.prod.yml up -d api console docs worker
docker compose -f docker/compose.prod.yml run --rm api pnpm --filter @pijarai/api prisma:deploy
```
