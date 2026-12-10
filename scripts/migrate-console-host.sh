#!/usr/bin/env bash
#
# One-way, idempotent .env migration for the console host rename:
#   console.pijarai.id  ->  dashboard.pijarai.id
#
# The API only accepts the exact console origin, and Caddy now serves the console
# on dashboard.pijarai.id while console.pijarai.id redirects. Leaving .env on the
# old host would break CORS and the staff origin gate after deploy.
#
# Only the exact legacy values are rewritten. Anything already customised is left
# untouched. A single backup (.env.pre-console-rename) is written before the
# first change. Safe to run repeatedly.
#
# Usage: bash scripts/migrate-console-host.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

NEW_ORIGIN="https://dashboard.pijarai.id"
LEGACY_ORIGIN="https://console.pijarai.id"

if [[ ! -s .env ]]; then
  echo "migrate-console-host: no .env, nothing to do"
  exit 0
fi

backup_once() {
  [[ -f .env.pre-console-rename ]] || cp -p .env .env.pre-console-rename
}

read_key() {
  grep -E "^[[:space:]]*$1=" .env | tail -n 1 | cut -d= -f2- || true
}

write_key() {
  local key=$1 value=$2 tmp
  tmp=$(mktemp)
  awk -v k="$key" -v v="$value" '
    BEGIN { done = 0 }
    $0 ~ ("^[[:space:]]*" k "=") && !done { print k "=" v; done = 1; next }
    { print }
    END { if (!done) print k "=" v }
  ' .env > "$tmp"
  mv "$tmp" .env
  chmod 600 .env
  echo "migrate-console-host: $key -> $value"
}

changed=0

# STAFF_CONSOLE_ORIGIN is the primary origin the API expects. During the rename
# window both hosts are served, so the guard must also accept the legacy one
# (STAFF_CONSOLE_LEGACY_ORIGIN) until the old DNS is retired.
staff=$(read_key STAFF_CONSOLE_ORIGIN)
if [[ "$staff" == "$LEGACY_ORIGIN" || -z "$staff" ]]; then
  backup_once
  write_key STAFF_CONSOLE_ORIGIN "$NEW_ORIGIN"
  changed=1
fi

legacy=$(read_key STAFF_CONSOLE_LEGACY_ORIGIN)
if [[ "$legacy" != "$LEGACY_ORIGIN" ]]; then
  backup_once
  write_key STAFF_CONSOLE_LEGACY_ORIGIN "$LEGACY_ORIGIN"
  changed=1
fi

# CORS_ORIGINS is a comma-separated list. Both hosts may serve the console during
# the rename window, so ADD the new origin but keep the legacy one until its DNS
# is retired. Dropping it early breaks whichever host users are still on.
cors=$(read_key CORS_ORIGINS)
if [[ -n "$cors" ]]; then
  deduped=""
  IFS=',' read -ra parts <<< "$cors"
  for part in "${parts[@]}"; do
    part=$(printf '%s' "$part" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')
    [[ -z "$part" ]] && continue
    case ",$deduped," in
      *",$part,"*) ;;
      *) deduped=${deduped:+$deduped,}$part ;;
    esac
  done
  for origin in "$NEW_ORIGIN" "$LEGACY_ORIGIN"; do
    case ",$deduped," in
      *",$origin,"*) ;;
      *) deduped=${deduped:+$deduped,}$origin ;;
    esac
  done
  if [[ "$deduped" != "$cors" ]]; then
    backup_once
    write_key CORS_ORIGINS "$deduped"
    changed=1
  fi
fi

# Email/OAuth links must point at the real console host, not localhost or the
# legacy origin. Only these known-bad values are rewritten; a deliberate custom
# value is preserved.
console_base=$(read_key CONSOLE_BASE_URL)
case "$console_base" in
  ""|"$LEGACY_ORIGIN"|"http://localhost:3002")
    backup_once
    write_key CONSOLE_BASE_URL "$NEW_ORIGIN"
    changed=1
    ;;
esac

if [[ "$changed" -eq 0 ]]; then
  echo "migrate-console-host: .env already on $NEW_ORIGIN"
else
  echo "migrate-console-host: .env updated (backup: .env.pre-console-rename)"
fi
