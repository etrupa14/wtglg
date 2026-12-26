# deploy: runbook

Flow (pull model, no inbound deploy access): push to `main` -> CI passes -> `Deploy` workflow builds amd64 images
(`ghcr.io/<owner>/wtglg-web`, `wtglg-migrate`, tag `sha-<7 chars>`) -> the `promote` job waits for your approval in the
`production` environment -> it re-tags those images `:production` (same digest) -> on the Lightsail instance the
`wtglg-poll.timer` (every 5 min) runs `poll.sh`, which sees the new `:production` image, reads its commit label,
downloads the `deploy/` files for that commit from GitHub, and runs `deploy.sh` (pull, migrate, `up -d`, curl `/api/health`
through Caddy). A failed migration or health check makes `deploy.sh` exit 1; `poll.sh` records the tag in `.failed` and does not
retry it. A pull/login failure (network, GHCR) exits 70 instead: `poll.sh` retries on the next tick, up to 5 times in a row
(counter in `.retries`), then marks `.failed`. Exit codes: 0 healthy, 1 real failure, 70 transient, 75 deploy lock held. The workflow cannot see the server's result, so check the journal (below).

Why pull: nothing connects to the server to deploy, so port 22 stays closed to the internet, GitHub holds no cloud
credentials, and the approval gate decides what the server may run (only an approved run can move `:production`).
Trade-offs: up to 5 minutes between approval and deploy, and no deploy result in the Actions UI.

On the box (`/opt/wtglg`): `compose.prod.yaml`, `Caddyfile`, `deploy.sh`, `backup.sh`, `poll.sh` (all fetched by the poller),
`.env` (you create, secrets), `.release` / `.release.prev` (images), `.deployed` (running tag), `.failed`, `.retries` (transient-failure counter), `.pause`, `host.env`.

## First-time setup

1. **AWS account**: on the Free plan, credits expire **2027-06-24**; upgrade to a paid plan before then (Billing console)
   or the account is suspended. Work in `ap-northeast-1` with `AWS_PROFILE=wtggrlg`.
2. **Terraform**: `infra/README.md` steps. Keep the outputs handy (`static_ip`, `server_iam_user`, bucket names).
3. **DNS**: A record `<domain>` -> `static_ip` (DNS only, not proxied). Add the SES records from `ses_verification_txt` and
   `ses_dkim_cnames`, plus SPF (`v=spf1 include:amazonses.com ~all`) and a DMARC TXT (`_dmarc`, e.g. `v=DMARC1; p=none`).
4. **SES**: wait for the identity to show Verified. A new account is in the *sandbox* (only verified recipients); verify your
   admin email for testing or request production access. Create SMTP credentials (SES console > SMTP settings) for `.env`.
5. **IAM access key for the server**: IAM console > Users > `wtggrlg-server` (output `server_iam_user`) > Security credentials >
   Create access key > "Application running outside AWS". Copy both values straight into the server `.env` in step 7.
   Never put them in Terraform, GitHub or a chat. The user can only touch the two buckets.
6. **GitHub** (repo `etrupa14/wtglg`; no variables or secrets are needed):
   - Settings > Environments > `production`: add yourself as required reviewer, restrict to branch `main`. This gate is what
     protects production, because only an approved run can move `:production`.
   - Branch ruleset on `main`: require the `CI` checks. Settings > Actions: require approval for outside collaborators.
   - Packages: after the first build, make `wtglg-web` and `wtglg-migrate` public (they hold no secrets; simplest), or
     create a PAT with only `read:packages` and write it to `/opt/wtglg/ghcr.user` + `/opt/wtglg/ghcr.token` (chmod 600).
   - The poller downloads `deploy/` files from `raw.githubusercontent.com/<repo>/<commit>/deploy/`, so the repo must be public.
7. **Create `.env` on the box**: Lightsail console > Instances > `wtggrlg-web` > Connect (browser SSH, user `ec2-user`), then
   `sudo -i; cd /opt/wtglg; vi .env; chmod 600 .env` using `deploy/.env.example`. `bootstrap.sh` already ran as the launch
   script (log: `/var/log/wtglg-bootstrap.log`); check `docker compose version` and `systemctl list-timers 'wtglg-*'`.
   Generate `BETTER_AUTH_SECRET` with `openssl rand -base64 32`. Fill `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` from step 5;
   `S3_BUCKET`, `PHOTO_PUBLIC_BASE_URL` and `CLOUDFRONT_DISTRIBUTION_ID` are Terraform outputs (`photos_bucket`,
   `photo_public_base_url`, `cloudfront_distribution_id`); the distribution id lets the app invalidate removed photos.
   If `/opt/wtglg/poll.sh` is missing (the launch script could not fetch it because it was not on `main` yet), copy it from the repo.
8. **First release**: merge to `main` (or Actions > Deploy > Run workflow on `main`), approve the `production` deployment.
   Within about 5 minutes the server deploys it (watch: `journalctl -u wtglg-poll -f`; or `systemctl start wtglg-poll` to run
   it now). The first run also issues the TLS certificate, so DNS must already resolve to the box.
9. First admin and reference data: sign in with `ADMIN_EMAIL`. After the first migration, load the reference data
   (25 destinations, 10 categories, 9 tag groups, 64 tags) once from the same image. It only inserts missing rows, so re-running is harmless:

   ```bash
   cd /opt/wtglg
   docker compose --env-file .env --env-file .release -f compose.prod.yaml --profile tools run --rm migrate npx tsx scripts/seed.ts
   ```

   Sample places and photos (`npm run db:seed:sample`) are for tests/CI only and are not in this image.

## Deploy

Merge to `main`; approve the `production` deployment in the Actions run; the server picks it up within 5 minutes.
Status on the box: `cat /opt/wtglg/.deployed` (running tag), `journalctl -u wtglg-poll -n 50`.

## Rollback

Preferred (no server access): Actions > Deploy > Run workflow on `main`, set `rollback_sha` to the first 7+ hex chars of a
previous good commit, approve. It skips the build and re-points `:production` at the existing `sha-<7>` images; the server
deploys them like any release. (If that tag was marked failed earlier on the box: `rm /opt/wtglg/.failed`.)

Emergency (on the box, browser SSH, as root):

```bash
touch /opt/wtglg/.pause                      # stop the poller from deploying over you
/opt/wtglg/deploy.sh sha-<previous 7 chars> <ghcr-owner-lowercase>
# later, after promoting a fixed release: rm /opt/wtglg/.pause
```

`.release.prev` shows the previous images. Migrations are forward-only: if the bad release ran a destructive migration,
restore a backup instead (below).

## Backups

Systemd timer `wtglg-backup.timer` at 03:00 PHT -> `backup.sh` -> `s3://<backups bucket>/db/` using the server IAM user's key
from `.env`. Expiry is an S3 lifecycle rule (`backup_retention_days`, default 30). Check:
`systemctl list-timers wtglg-backup.timer`, `journalctl -u wtglg-backup`. Lightsail automatic snapshots are not enabled
(optional extra layer with a small storage charge; manual snapshots in the console before risky changes are fine).

## Restore a backup

```bash
cd /opt/wtglg && . ./host.env
export AWS_ACCESS_KEY_ID=$(grep -E '^S3_ACCESS_KEY_ID=' .env | cut -d= -f2-) AWS_SECRET_ACCESS_KEY=$(grep -E '^S3_SECRET_ACCESS_KEY=' .env | cut -d= -f2-)
aws s3 ls "s3://$BACKUP_BUCKET/db/" --region "$AWS_REGION"          # pick a file
aws s3 cp "s3://$BACKUP_BUCKET/db/<file>.sql.gz" /var/tmp/restore.sql.gz --region "$AWS_REGION"
DC="docker compose --env-file .env --env-file .release -f compose.prod.yaml"
touch .pause; $DC stop web
$DC exec -T db psql -U wtglg -d postgres -c "DROP DATABASE wtglg" -c "CREATE DATABASE wtglg"
gunzip -c /var/tmp/restore.sql.gz | $DC exec -T db psql -U wtglg -d wtglg
$DC up -d web && rm /var/tmp/restore.sql.gz .pause
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
```

(If the dump needs PostGIS and fails on the extension, run `CREATE EXTENSION postgis;` in the new database first.)
Rebuilding the whole box (replace `aws_lightsail_instance.web`, see `infra/README.md`): redo steps 7-8 (new `.env`), then restore.
Test a restore once, early, on a scratch database, before you need it.

## Rotate secrets

- App secrets (`BETTER_AUTH_SECRET`, `SMTP_*`, `ADMIN_EMAIL`): edit `/opt/wtglg/.env`, then
  `cd /opt/wtglg && docker compose --env-file .env --env-file .release -f compose.prod.yaml up -d --force-recreate web`.
  Changing `BETTER_AUTH_SECRET` signs everyone out.
- `POSTGRES_PASSWORD`: also run `ALTER USER wtglg PASSWORD '...'` inside the db container, then update `.env` and recreate `web`.
- SES SMTP credentials: create new ones in the console, update `.env`, delete the old IAM user/key.
- Server S3 key: IAM console, create a second key for `wtggrlg-server`, update `.env`, recreate `web`, run a backup by hand
  (`systemctl start wtglg-backup`), then delete the old key.
- GHCR PAT (if used): replace `ghcr.token`.

## Logs and debugging

- Shell on the box: Lightsail console > Connect (browser SSH). Port 22 is closed to everything else.
- Deploys: `journalctl -u wtglg-poll -n 100`. Containers: `cd /opt/wtglg; docker compose --env-file .env --env-file .release -f compose.prod.yaml logs -f web`
  (also `caddy`, `db`). Docker keeps 3 x 10 MB per container.
- Bootstrap: `/var/log/wtglg-bootstrap.log`. Backups: `journalctl -u wtglg-backup`.
- Memory: `docker stats --no-stream`, `free -m`. Limits are in `compose.prod.yaml` (sized for 2 GB).
