#!/usr/bin/env bash
# Runs ON the instance (CI sends it over SSM; you can also run it by hand in an SSM session).
#   bash /opt/wtglg/deploy.sh <image-tag> <ghcr-owner-lowercase>
#   e.g. bash /opt/wtglg/deploy.sh sha-1a2b3c4 etrupa14        (rollback = pass an older tag)
set -euo pipefail

TAG="${1:?usage: deploy.sh <image-tag> <ghcr-owner>}"
OWNER="${2:?usage: deploy.sh <image-tag> <ghcr-owner>}"
cd /opt/wtglg
[ -f .env ] || { echo "Missing /opt/wtglg/.env (see .env.example)"; exit 1; }
chmod 600 .env  # holds the DB password and app secrets

# Optional, for private GHCR images: ghcr.user (username) + ghcr.token (PAT with read:packages only).
if [ -f ghcr.token ] && [ -f ghcr.user ]; then
  docker login ghcr.io -u "$(cat ghcr.user)" --password-stdin < ghcr.token
fi

if [ -f .release ]; then cp .release .release.prev; fi
cat > .release <<REL
WEB_IMAGE=ghcr.io/${OWNER}/wtglg-web:${TAG}
MIGRATE_IMAGE=ghcr.io/${OWNER}/wtglg-migrate:${TAG}
REL

dc() { docker compose --env-file .env --env-file .release -f compose.prod.yaml "$@"; }

dc pull web migrate
dc up -d db
dc run --rm migrate
dc up -d --remove-orphans
docker image prune -f >/dev/null

# Health check through Caddy (TLS + routing included). Allows time for first-time certificate issuance.
SITE_DOMAIN=$(grep -E '^SITE_DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '"')
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 --resolve "${SITE_DOMAIN}:443:127.0.0.1" "https://${SITE_DOMAIN}/api/health" >/dev/null; then
    echo "Healthy: ${TAG}"
    exit 0
  fi
  sleep 5
done

echo "UNHEALTHY after deploy of ${TAG}. Previous release file: $(cat .release.prev 2>/dev/null || echo none)"
dc ps || true
dc logs --tail 40 web caddy || true
exit 1
