#!/usr/bin/env bash
# Runs ON the instance: poll.sh calls it for each promoted release; you can also run it by hand in the
# Lightsail browser SSH console (as root).
#   /opt/wtglg/deploy.sh <image-tag> <ghcr-owner-lowercase>
#   e.g. /opt/wtglg/deploy.sh sha-1a2b3c4 etrupa14        (rollback = pass an older tag; `touch .pause` first)
# Exit codes (poll.sh depends on these):
#   0  healthy
#   1  real failure: migration, container start or health check (poll.sh marks the tag .failed)
#   70 transient: registry login/pull failed, i.e. network or GHCR trouble (poll.sh retries, capped)
#   75 another deploy holds the lock (poll.sh retries next tick)
set -euo pipefail

TAG="${1:?usage: deploy.sh <image-tag> <ghcr-owner>}"
OWNER="${2:?usage: deploy.sh <image-tag> <ghcr-owner>}"
cd /opt/wtglg
exec 9>/var/lock/wtglg-deploy.lock
flock -n 9 || { echo "Another deploy is running."; exit 75; }
[ -f .env ] || { echo "Missing /opt/wtglg/.env (see .env.example)"; exit 1; }
chmod 600 .env  # holds the DB password and app secrets

# Optional, for private GHCR images: ghcr.user (username) + ghcr.token (PAT with read:packages only).
if [ -f ghcr.token ] && [ -f ghcr.user ]; then
  chmod 600 ghcr.token ghcr.user
  docker login ghcr.io -u "$(cat ghcr.user)" --password-stdin < ghcr.token || { echo "GHCR login failed (transient?)"; exit 70; }
fi

if [ -f .release ]; then cp .release .release.prev; fi
cat > .release <<REL
WEB_IMAGE=ghcr.io/${OWNER}/wtglg-web:${TAG}
MIGRATE_IMAGE=ghcr.io/${OWNER}/wtglg-migrate:${TAG}
REL

dc() { docker compose --env-file .env --env-file .release -f compose.prod.yaml "$@"; }

# Nothing is running from the new images yet, so a pull failure is safe to retry later.
dc pull web migrate || { echo "Image pull failed (network/registry); exit 70 so the poller retries."; exit 70; }
dc up -d db
dc run --rm migrate
dc up -d --remove-orphans
docker image prune -f >/dev/null

# Health check through Caddy (TLS + routing included). Allows time for first-time certificate issuance.
SITE_DOMAIN=$(grep -E '^SITE_DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '"')
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 --resolve "${SITE_DOMAIN}:443:127.0.0.1" "https://${SITE_DOMAIN}/api/health" >/dev/null; then
    echo "$TAG" > .deployed
    echo "Healthy: ${TAG}"
    exit 0
  fi
  sleep 5
done

echo "UNHEALTHY after deploy of ${TAG}. Previous release file: $(cat .release.prev 2>/dev/null || echo none)"
dc ps || true
dc logs --tail 40 web caddy || true
exit 1
