#!/usr/bin/env bash
#
# PijarAI — deploy satu perintah.
#
# Menjalankan seluruh stack produksi: database, migrate, seed, dan semua service.
# Jalankan setelah `bash scripts/init-env.sh`.
#
#   bash scripts/deploy.sh

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

COMPOSE="docker compose --env-file .env -f docker/compose.prod.yml"

if [ ! -s .env ]; then
  echo "❌ .env belum ada atau kosong. Jalankan dulu: bash scripts/init-env.sh"
  exit 1
fi

echo "▶ 1/4  Menyalakan database + Redis + 9Router..."
$COMPOSE up -d postgres redis nine-router

echo "▶ 2/4  Menunggu database siap..."
for i in $(seq 1 30); do
  if $COMPOSE exec -T postgres pg_isready -U pijarai >/dev/null 2>&1; then
    echo "    database siap."
    break
  fi
  sleep 2
done

echo "▶ 3/4  Build image + migrate + seed..."
$COMPOSE build api
$COMPOSE run --rm api sh -lc "pnpm --filter @pijarai/api prisma:deploy && pnpm --filter @pijarai/api prisma:seed"

echo "▶ 4/4  Menyalakan semua service (api, worker, console, docs, caddy)..."
$COMPOSE up -d

echo ""
echo "✅ Deploy selesai."
echo ""
$COMPOSE ps
echo ""
echo "Langkah berikutnya:"
echo "  1. Arahkan DNS di Cloudflare (A record @, api, console, docs → IP VPS ini)."
echo "  2. Buka https://console.pijarai.id dan login sebagai admin."
echo ""
