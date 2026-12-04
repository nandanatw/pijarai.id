#!/usr/bin/env bash
# Sent over SSH from the verified CI checkout, not loaded from the old server tree.
set -euo pipefail

if [[ $# -ne 2 || "$1" != /* || ! "$2" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: remote-deploy.sh /absolute/checkout/path verified-sha" >&2
  exit 1
fi

DEPLOY_PATH=$1
DEPLOY_SHA=$2
cd -- "$DEPLOY_PATH"
if [[ "$(pwd -P)" != "$(git rev-parse --show-toplevel)" ]]; then
  echo "DEPLOY_PATH must be the root of the production checkout." >&2
  exit 1
fi

# Keep the lock outside tracked files and hold it through the entire deploy.
exec 9>"$(git rev-parse --git-common-dir)/deploy.lock"
flock -w 300 9

if [[ "$(git symbolic-ref --quiet --short HEAD)" != main ]]; then
  echo "Production checkout must be on main." >&2
  exit 1
fi
if [[ -n "$(git status --porcelain --untracked-files=no --ignore-submodules=none)" ]]; then
  echo "Refusing to deploy a checkout with tracked changes." >&2
  exit 1
fi

git fetch --no-tags origin refs/heads/main
if [[ "$(git rev-parse 'FETCH_HEAD^{commit}')" != "$DEPLOY_SHA" ]]; then
  echo "Refusing a stale deploy: origin/main no longer matches the verified SHA." >&2
  exit 1
fi
if ! git merge-base --is-ancestor HEAD "$DEPLOY_SHA"; then
  echo "Refusing to rewind or replace divergent production history." >&2
  exit 1
fi
git merge --ff-only "$DEPLOY_SHA"
if [[ "$(git rev-parse HEAD)" != "$DEPLOY_SHA" ]] ||
   [[ -n "$(git status --porcelain --untracked-files=no --ignore-submodules=none)" ]]; then
  echo "Production checkout does not match the verified commit cleanly." >&2
  exit 1
fi

exec bash scripts/deploy.sh
