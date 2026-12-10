#!/usr/bin/env bash
#
# Preflight: the API only accepts the exact console origin, and the browser
# origin is whatever Caddy actually serves the console on. If `.env` still names
# a host that Caddy now redirects to another host, the console would load from a
# different origin than the API allows and every request would fail CORS.
#
# Usage: bash scripts/check-origins.sh [docker/Caddyfile]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CADDYFILE=${1:-docker/Caddyfile}

if [[ ! -s .env ]]; then
  echo "check-origins: .env missing; run bash scripts/init-env.sh" >&2
  exit 1
fi
if [[ ! -f "$CADDYFILE" ]]; then
  echo "check-origins: $CADDYFILE not found" >&2
  exit 1
fi

env_value() {
  grep -E "^[[:space:]]*$1=" .env | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//"
}

STAFF_ORIGIN=$(env_value STAFF_CONSOLE_ORIGIN)
CORS_ORIGINS=$(env_value CORS_ORIGINS)

if [[ ! "$STAFF_ORIGIN" =~ ^https://[^/]+$ ]]; then
  echo "check-origins: STAFF_CONSOLE_ORIGIN must be an exact https origin without path or trailing slash (got '$STAFF_ORIGIN')" >&2
  exit 1
fi

case ",$CORS_ORIGINS," in
  *",$STAFF_ORIGIN,"*) ;;
  *)
    echo "check-origins: STAFF_CONSOLE_ORIGIN ($STAFF_ORIGIN) is not listed in CORS_ORIGINS ($CORS_ORIGINS)" >&2
    exit 1
    ;;
esac

host=${STAFF_ORIGIN#https://}

# Hosts (one per Caddy site block) that proxy to the console as the whole site.
# A block that only proxies a matcher (e.g. `@storefront` on the apex) is NOT a
# console origin: only a subset of paths would work and the API origin check
# would still reject it.
CONSOLE_HOSTS=$(awk '
  /^[A-Za-z0-9*._-]+[[:space:]]*\{/ { site = $1; matcher = 0 }
  /^[[:space:]]*@[A-Za-z0-9_-]+[[:space:]]+path/ { matcher = 1 }
  /^[[:space:]]*reverse_proxy[[:space:]]+console:/ { if (site != "" && !matcher) print site }
' "$CADDYFILE" | sort -u)

if ! grep -qx "$host" <<< "$CONSOLE_HOSTS"; then
  echo "check-origins: $host is not a console proxy host in $CADDYFILE" >&2
  echo "check-origins: console proxy hosts found:" >&2
  if [[ -n "$CONSOLE_HOSTS" ]]; then
    sed 's/^/  - /' <<< "$CONSOLE_HOSTS" >&2
  else
    echo "  (none)" >&2
  fi
  echo "check-origins: update STAFF_CONSOLE_ORIGIN and CORS_ORIGINS in .env to the correct host" >&2
  exit 1
fi

echo "check-origins: OK ($STAFF_ORIGIN proxies to console in $CADDYFILE)"