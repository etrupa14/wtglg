#!/usr/bin/env bash
# Deploy poller, run by the wtglg-poll systemd timer every 5 minutes (installed by bootstrap.sh).
# PULL model: nothing connects to this server to deploy. The GitHub "Deploy" workflow, after the owner approves the
# `production` environment, re-tags an already-built image as :production. This script notices, then:
#   1. reads the commit from the image label,
#   2. fetches deploy/ files from GitHub at exactly that commit (public repo),
#   3. runs deploy.sh (pull, migrate, up, health check).
# Pause automatic deploys: touch /opt/wtglg/.pause   (resume: rm it). See deploy/README.md.
set -euo pipefail

cd /opt/wtglg
# shellcheck disable=SC1091
. ./host.env   # GITHUB_REPO (owner/name), GHCR_OWNER (lowercase)

[ -f .env ] || { echo "No /opt/wtglg/.env yet; nothing to do."; exit 0; }
[ ! -f .pause ] || { echo "Paused (/opt/wtglg/.pause exists)."; exit 0; }

# Optional, for private GHCR images: ghcr.user + ghcr.token (read:packages only).
if [ -f ghcr.token ] && [ -f ghcr.user ]; then
  docker login ghcr.io -u "$(cat ghcr.user)" --password-stdin < ghcr.token >/dev/null
fi

WEB="ghcr.io/${GHCR_OWNER}/wtglg-web:production"
docker pull -q "$WEB" >/dev/null || { echo "Could not pull $WEB (nothing promoted yet?)."; exit 0; }

REV=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$WEB")
[[ "$REV" =~ ^[0-9a-f]{40}$ ]] || { echo "Image has no valid revision label ('$REV'); refusing to deploy."; exit 1; }
TAG="sha-${REV:0:7}"

[ "$TAG" != "$(cat .deployed 2>/dev/null || true)" ] || exit 0   # already running this release
[ "$TAG" != "$(cat .failed 2>/dev/null || true)" ] || { echo "$TAG failed earlier; not retrying (rm .failed to retry)."; exit 0; }

echo "New release: $TAG (commit $REV)"

# Fetch the deploy files for that commit into a scratch dir, syntax-check, then install.
NEW=$(mktemp -d /var/tmp/wtglg-bundle.XXXXXX)
trap 'rm -rf "$NEW"' EXIT
for f in compose.prod.yaml Caddyfile deploy.sh backup.sh poll.sh; do
  curl -fsSL --retry 3 --max-time 30 "https://raw.githubusercontent.com/${GITHUB_REPO}/${REV}/deploy/${f}" -o "$NEW/$f"
done
for f in deploy.sh backup.sh poll.sh; do bash -n "$NEW/$f"; done
install -m 0644 "$NEW/compose.prod.yaml" "$NEW/Caddyfile" /opt/wtglg/
install -m 0750 "$NEW/deploy.sh" "$NEW/backup.sh" /opt/wtglg/
# Replace poll.sh atomically (this script is still running from the old inode).
install -m 0750 "$NEW/poll.sh" /opt/wtglg/poll.sh.new && mv -f /opt/wtglg/poll.sh.new /opt/wtglg/poll.sh

set +e
/opt/wtglg/deploy.sh "$TAG" "$GHCR_OWNER"
RC=$?
set -e
# deploy.sh exit codes: 0 healthy, 1 real failure (migrate/health), 70 transient (pull/login), 75 locked.
MAX_TRANSIENT_RETRIES=5   # ~25 min at one poll per 5 min, then treated as a real failure
case "$RC" in
  0)  echo "$TAG" > .deployed; rm -f .failed .retries ;;
  75) echo "Another deploy is running; will retry next tick." ;;
  70)
    N=0
    if [ "$(cut -d' ' -f1 .retries 2>/dev/null || true)" = "$TAG" ]; then N=$(cut -d' ' -f2 .retries); fi
    N=$((N + 1))
    if [ "$N" -ge "$MAX_TRANSIENT_RETRIES" ]; then
      echo "$TAG" > .failed; rm -f .retries
      echo "Deploy of $TAG hit transient errors $N times in a row; marking failed (rm .failed to retry)."; exit 70
    fi
    echo "$TAG $N" > .retries
    echo "Transient failure (pull/network) for $TAG, attempt $N of $MAX_TRANSIENT_RETRIES; retrying next tick."
    exit 0 ;;
  *)  echo "$TAG" > .failed; rm -f .retries; echo "Deploy of $TAG failed (exit $RC). Fix forward by promoting a new release, or roll back (deploy/README.md)."; exit "$RC" ;;
esac
