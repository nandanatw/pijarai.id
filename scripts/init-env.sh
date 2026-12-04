#!/usr/bin/env bash
#
# PijarAI — generate .env otomatis.
#
# Membuat file .env dari .env.example dan mengisi SEMUA secret dengan nilai acak
# yang kuat, sehingga Anda tidak perlu mengisi manual. Jalankan sekali di VPS:
#
#   bash scripts/init-env.sh
#
# Setelah selesai, password admin akan ditampilkan. Simpan baik-baik.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ -f .env ]; then
  echo "⚠️  File .env sudah ada."
  echo "   Kalau mau generate ulang: rm .env lalu jalankan lagi skrip ini."
  exit 0
fi

if [ ! -f .env.example ]; then
  echo "❌ .env.example tidak ditemukan. Pastikan Anda di root repo PijarAI."
  exit 1
fi

# Semua nilai memakai hex (hanya 0-9a-f) agar aman untuk sed dan tidak perlu escaping.
gen() { node -e "console.log(require('crypto').randomBytes($1).toString('hex'))"; }

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node.js tidak ditemukan. Install dulu: apt-get install -y nodejs"
  exit 1
fi

ENC_KEY="$(gen 32)"
JWT_A="$(gen 48)"
JWT_R="$(gen 48)"
DB_PW="$(gen 24)"
NR_API="$(gen 24)"
NR_PW="$(gen 16)"
NR_JWT="$(gen 24)"
NR_SALT="$(gen 16)"
GRAFANA_PW="$(gen 16)"
SEED_PW="$(gen 16)"

cp .env.example .env

set_kv() {
  local key="$1" val="$2"
  if grep -q "^${key}=" .env; then
    sed -i "s|^${key}=.*|${key}=${val}|" .env
  else
    printf '%s=%s\n' "$key" "$val" >> .env
  fi
}

set_kv "POSTGRES_PASSWORD"          "$DB_PW"
set_kv "DATABASE_URL"               "postgresql://pijarai:${DB_PW}@postgres:5432/pijarai?schema=public"
set_kv "REDIS_URL"                  "redis://redis:6379"
set_kv "ENCRYPTION_KEY"             "$ENC_KEY"
set_kv "JWT_ACCESS_SECRET"          "$JWT_A"
set_kv "JWT_REFRESH_SECRET"         "$JWT_R"
set_kv "CORS_ORIGINS"               "https://console.pijarai.id"
set_kv "UPSTREAM_DRIVER"            "ninrouter"
set_kv "NINEROUTER_API_KEY_SECRET"  "$NR_API"
set_kv "NINEROUTER_INITIAL_PASSWORD" "$NR_PW"
set_kv "NINEROUTER_ADMIN_PASSWORD"   "$NR_PW"
set_kv "NINEROUTER_JWT_SECRET"      "$NR_JWT"
set_kv "NINEROUTER_MACHINE_ID_SALT" "$NR_SALT"
# Production must pin a specific tag/digest (compose refuses an unpinned/latest
# image). Override NINEROUTER_IMAGE with a concrete version after generate.
set_kv "NINEROUTER_IMAGE"           "ghcr.io/decolua/9router:latest"
set_kv "GRAFANA_ADMIN_PASSWORD"     "$GRAFANA_PW"
set_kv "SEED_ADMIN_PASSWORD"        "$SEED_PW"
# Production requires email verification (see GO-LIVE-RUNBOOK).
set_kv "EMAIL_REQUIRE_VERIFICATION" "true"

chmod 600 .env

echo ""
echo "✅ .env berhasil dibuat dengan semua secret acak."
echo ""
echo "┌───────────────────────────────────────────────────────────┐"
echo "│  SIMPAN INFORMASI INI (login admin nanti):                 │"
echo "│                                                            │"
echo "│    Email    : admin@pijarai.id                             │"
echo "│    Password : ${SEED_PW}                  │"
echo "│                                                            │"
echo "└───────────────────────────────────────────────────────────┘"
echo ""
echo "Langkah berikutnya:"
echo "  bash scripts/deploy.sh"
echo ""
echo "⚠️  PENTING: pin versi 9Router sebelum go-live. Ganti di .env:"
echo "     NINEROUTER_IMAGE=ghcr.io/decolua/9router:<versi-tetap>"
echo ""
