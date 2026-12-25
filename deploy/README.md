# deploy: runbook

Flow: push to `main` -> CI passes -> `Deploy` workflow builds arm64 images (`ghcr.io/<owner>/wtglg-web`, `wtglg-migrate`,
tags `sha-<7 chars>` and `latest`) -> job waits for approval in the `production` environment -> assumes the AWS deploy role
via OIDC -> SSM Run Command on the instance: write files to `/opt/wtglg`, `deploy.sh` pulls images, runs migrations,
`up -d`, curls `/api/health` through Caddy. Any failure fails the job.

On the box (`/opt/wtglg`): `compose.prod.yaml`, `Caddyfile`, `deploy.sh`, `backup.sh` (shipped by CI),
`.env` (you create, secrets), `.release` (current images), `.release.prev`, `host.env` (backup bucket).

## First-time setup

1. **AWS account**: create it, note the free-plan credit expiry. Do the work in `ap-northeast-1`.
2. **Terraform**: `infra/README.md` apply steps. Keep the outputs handy.
3. **DNS**: A record `<domain>` -> `elastic_ip`. Add the SES records from `ses_verification_txt` and `ses_dkim_cnames`.
   Also add SPF (`v=spf1 include:amazonses.com ~all`) and a DMARC TXT (`_dmarc`, e.g. `v=DMARC1; p=none`).
4. **SES**: wait for the identity to show Verified. A new account is in the *sandbox* (can only mail verified addresses).
   Either verify your admin email as an identity for testing, or request production access (SES console > Account dashboard).
   Create SMTP credentials (SES console > SMTP settings > Create SMTP credentials). Use the SMTP username/password in `.env`.
5. **GitHub** (repo `etrupa14/wtglg`):
   - Settings > Environments > New `production`: add yourself as required reviewer, restrict to branch `main`.
   - Settings > Secrets and variables > Actions > Variables: `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION` (`ap-northeast-1`), `EC2_INSTANCE_ID`.
     If the repo is private, also `BUILD_RUNNER=ubuntu-latest` (QEMU build, slower).
   - Branch protection on `main`: require the `CI` checks.
   - Packages: after the first build, either make the two GHCR packages public (images hold no secrets; simplest), or
     create a PAT with only `read:packages`, then on the box write `/opt/wtglg/ghcr.user` and `/opt/wtglg/ghcr.token` (chmod 600).
6. **Create `.env` on the box**: `aws ssm start-session --target <instance_id>` (needs the Session Manager plugin), then
   `sudo -i; cd /opt/wtglg; vi .env; chmod 600 .env` using `deploy/.env.example`. `bootstrap.sh` already ran as user-data
   (log: `/var/log/wtglg-bootstrap.log`); check `docker compose version`.
   Generate `BETTER_AUTH_SECRET` with `openssl rand -base64 32`. Values for `S3_BUCKET` and `PHOTO_PUBLIC_BASE_URL` are Terraform outputs.
7. **First deploy**: Actions > Deploy > Run workflow (or push to main), approve. First run issues the TLS certificate,
   so the health check may take a minute or two; DNS must already resolve to the box.
8. First admin and reference data: sign in with `ADMIN_EMAIL`. After the first migration (the first deploy runs it, or
   `bash /opt/wtglg/deploy.sh ...`; manually `dc run --rm migrate`), load the reference data (12 destinations, 10
   categories) once from the same image. It only inserts missing rows, so re-running is harmless and admin edits are kept:

   ```bash
   cd /opt/wtglg && set -a && . ./.release && set +a   # MIGRATE_IMAGE
   docker compose --env-file .env -f compose.prod.yaml --profile tools run --rm migrate npx tsx scripts/seed.ts
   ```

   Sample places and photos (`npm run db:seed:sample`) are for tests/CI only and are not in this image.

## Deploy

Merge to `main`; approve the `production` deployment in the Actions run. Manual: Actions > Deploy > Run workflow.

## Rollback to a previous sha

Images stay in GHCR. In an SSM session (or via `aws ssm send-command`) run:

```bash
bash /opt/wtglg/deploy.sh sha-<previous 7 chars> <ghcr-owner-lowercase>
```

or re-run the Deploy workflow from an older commit. `.release.prev` shows the previous images. Migrations are forward-only:
if the bad release ran a destructive migration, restore a backup instead (below).

## Restore a backup

```bash
cd /opt/wtglg && . ./host.env
aws s3 ls "s3://$BACKUP_BUCKET/db/" --region "$AWS_REGION"          # pick a file
aws s3 cp "s3://$BACKUP_BUCKET/db/<file>.sql.gz" /var/tmp/restore.sql.gz --region "$AWS_REGION"
DC="docker compose --env-file .env --env-file .release -f compose.prod.yaml"
$DC stop web
$DC exec -T db psql -U wtglg -d postgres -c "DROP DATABASE wtglg" -c "CREATE DATABASE wtglg"
gunzip -c /var/tmp/restore.sql.gz | $DC exec -T db psql -U wtglg -d wtglg
$DC up -d web && rm /var/tmp/restore.sql.gz
```

(If the dump needs PostGIS and fails on the extension, run `CREATE EXTENSION postgis;` in the new database first.)
Test a restore once, early, on a scratch database, before you need it.

Backups: systemd timer `wtglg-backup.timer` at 03:00 PHT -> `backup.sh` -> `s3://<backups bucket>/db/`. Expiry is an S3 lifecycle rule
(`backup_retention_days`, default 30). Check: `systemctl list-timers wtglg-backup.timer`, `journalctl -u wtglg-backup`.
Consider EBS snapshots (Data Lifecycle Manager) as a second layer later.

## Rotate secrets

- App secrets (`BETTER_AUTH_SECRET`, `SMTP_*`, `ADMIN_EMAIL`): edit `/opt/wtglg/.env`, then
  `cd /opt/wtglg && docker compose --env-file .env --env-file .release -f compose.prod.yaml up -d --force-recreate web`.
  Changing `BETTER_AUTH_SECRET` signs everyone out.
- `POSTGRES_PASSWORD`: also run `ALTER USER wtglg PASSWORD '...'` inside the db container, then update `.env` and recreate `web`.
- SES SMTP credentials: create new ones in the console, update `.env`, delete the old IAM user/key.
- AWS access has no long-lived keys (instance role, OIDC). GHCR PAT (if used): replace `ghcr.token`.

## Logs and debugging

- Shell on the box: `aws ssm start-session --target <instance_id>` (no SSH).
- Containers: `cd /opt/wtglg; docker compose --env-file .env --env-file .release -f compose.prod.yaml logs -f web` (also `caddy`, `db`).
  Docker keeps 3 x 10 MB per container.
- Bootstrap: `/var/log/wtglg-bootstrap.log`. Backups: `journalctl -u wtglg-backup`.
- Memory: `docker stats --no-stream`, `free -m`. Limits are in `compose.prod.yaml` (sized for 2 GB).
