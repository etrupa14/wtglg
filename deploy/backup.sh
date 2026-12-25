#!/usr/bin/env bash
# Nightly Postgres dump to S3 (run by the wtglg-backup systemd timer, installed by bootstrap.sh).
# Retention is an S3 lifecycle rule on the backups bucket, not handled here.
set -euo pipefail
cd /opt/wtglg
# shellcheck disable=SC1091
. ./host.env   # BACKUP_BUCKET, AWS_REGION

# No deploy yet means no .release (compose needs it) and no database: nothing to back up.
[ -f .release ] || { echo "No .release yet (no deploy has happened); skipping backup."; exit 0; }

# The S3 keys are the same ones the app uses (server IAM user); read just those two lines from .env.
AWS_ACCESS_KEY_ID=$(grep -E '^S3_ACCESS_KEY_ID=' .env | head -n1 | cut -d= -f2- | tr -d '"')
AWS_SECRET_ACCESS_KEY=$(grep -E '^S3_SECRET_ACCESS_KEY=' .env | head -n1 | cut -d= -f2- | tr -d '"')
[ -n "$AWS_ACCESS_KEY_ID" ] && [ -n "$AWS_SECRET_ACCESS_KEY" ] || { echo "S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY missing in .env"; exit 1; }
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY

TS=$(date -u +%Y%m%dT%H%M%SZ)
TMP=$(mktemp /var/tmp/wtglg-dump.XXXXXX)
trap 'rm -f "$TMP"' EXIT

docker compose --env-file .env --env-file .release -f compose.prod.yaml exec -T db \
  pg_dump -U wtglg -d wtglg --no-owner | gzip -9 > "$TMP"

# Fail instead of uploading an empty/partial dump.
[ "$(stat -c %s "$TMP")" -gt 1024 ] || { echo "dump suspiciously small"; exit 1; }

aws s3 cp "$TMP" "s3://${BACKUP_BUCKET}/db/wtglg-${TS}.sql.gz" --region "$AWS_REGION" --only-show-errors
echo "Backup uploaded: db/wtglg-${TS}.sql.gz"
