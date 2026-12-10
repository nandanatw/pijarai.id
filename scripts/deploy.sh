#!/usr/bin/env bash
#
# PijarAI - deploy satu perintah.
#
# Menjalankan seluruh stack produksi tanpa seed rutin.
# Jalankan setelah `bash scripts/init-env.sh`.
#
#   bash scripts/deploy.sh
#   bash scripts/deploy.sh --seed  # Bootstrap awal saja.

set -euo pipefail

SEED=false
if [[ $# -eq 1 && "$1" == --seed ]]; then
  SEED=true
elif [[ $# -ne 0 ]]; then
  echo "Usage: bash scripts/deploy.sh [--seed]" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

COMPOSE=(docker compose --env-file .env -f docker/compose.prod.yml)

if [ ! -s .env ]; then
  echo ".env belum ada atau kosong. Jalankan dulu: bash scripts/init-env.sh" >&2
  exit 1
fi

echo "0/4  Menyelaraskan origin console..."
bash scripts/migrate-console-host.sh
bash scripts/check-origins.sh

echo "1/4  Build semua image aplikasi sebelum migrasi..."
"${COMPOSE[@]}" build

echo "2/4  Menyalakan dan menunggu database + Redis + 9Router..."
"${COMPOSE[@]}" up -d --no-build --wait --wait-timeout 120 postgres redis nine-router

# Named volume dibuat Docker sebagai root; 9Router berjalan sebagai node dan butuh
# menulis state auth / katalognya. Tanpa ini login admin 9Router membalas 500.
"${COMPOSE[@]}" run --rm --no-deps --user root --entrypoint sh nine-router \
  -lc 'chown -R node:node /data'

echo "3/4  Menjalankan migrasi..."
"${COMPOSE[@]}" run --rm --no-deps -T api pnpm --filter @pijarai/api prisma:deploy
if [[ "$SEED" == true ]]; then
  "${COMPOSE[@]}" run --rm --no-deps -T api pnpm --filter @pijarai/api prisma:seed
fi

echo "4/4  Menyalakan dan menunggu semua service..."
"${COMPOSE[@]}" up -d --no-build --wait --wait-timeout 180

"${COMPOSE[@]}" ps
echo "Deploy selesai."
