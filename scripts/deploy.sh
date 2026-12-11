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

echo "0/5  Menyelaraskan origin console..."
bash scripts/migrate-console-host.sh
bash scripts/check-origins.sh

echo "1/5  Build semua image aplikasi sebelum migrasi..."
"${COMPOSE[@]}" build

echo "2/5  Menyalakan dan menunggu database + Redis + 9Router..."
"${COMPOSE[@]}" up -d --no-build --wait --wait-timeout 120 postgres redis nine-router

# Named volume dibuat Docker sebagai root; 9Router berjalan sebagai node dan butuh
# menulis state auth / katalognya. Tanpa ini login admin 9Router membalas 500.
"${COMPOSE[@]}" run --rm --no-deps --user root --entrypoint sh nine-router \
  -lc 'chown -R node:node /data'

echo "3/5  Menjalankan migrasi..."
"${COMPOSE[@]}" run --rm --no-deps -T api pnpm --filter @pijarai/api prisma:deploy
if [[ "$SEED" == true ]]; then
  "${COMPOSE[@]}" run --rm --no-deps -T api pnpm --filter @pijarai/api prisma:seed
fi

echo "4/5  Menyalakan dan menunggu semua service..."
"${COMPOSE[@]}" up -d --no-build --wait --wait-timeout 180

# The Caddyfile is bind-mounted as a single file. `compose up` only reacts to
# service-definition changes, so a changed Caddyfile leaves caddy "Running" with
# the old config, and git replacing the file leaves the container on a stale
# inode. Recreate caddy so the mount is re-established and the new config loads.
# A recreate also proves the config parses: a bad Caddyfile fails the health gate.
echo "5/5  Menerapkan konfigurasi Caddy (recreate)..."
"${COMPOSE[@]}" up -d --no-deps --force-recreate --wait --wait-timeout 90 caddy

"${COMPOSE[@]}" ps
echo "Deploy selesai."
