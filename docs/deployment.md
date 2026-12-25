# Deployment

**Status: not deployed yet.** The AWS account is being connected, the domain `wtggrlg.com` is not registered, and the CI
and Deploy workflows have not run on GitHub yet. Everything below is ready in the repo but untested end to end.

Detailed runbooks (keep these as the source of truth for commands):

- [`infra/README.md`](../infra/README.md): Terraform apply steps and the monthly cost table
- [`deploy/README.md`](../deploy/README.md): first-time setup, deploy, rollback, backups and restore, rotating secrets, logs

## What production looks like

| Piece | Where | Defined in |
|---|---|---|
| App (Next.js standalone, arm64) | Container `web` on one EC2 `t4g.small` (2 GB, Graviton) | `web/Dockerfile` (target `runner`), `deploy/compose.prod.yaml` |
| Database (Postgres 17 + PostGIS) | Container `db` on the same instance, data on the encrypted root volume | `deploy/compose.prod.yaml` |
| HTTPS | Container `caddy`, automatic Let's Encrypt certificate for `SITE_DOMAIN`; adds the security headers and sets `X-Forwarded-For` for the app | `deploy/Caddyfile` |
| Migrations | One-off container from the `migrate` image, run by every deploy | `web/Dockerfile` (target `migrate`), `deploy/deploy.sh` |
| Photos | Private, versioned S3 bucket (old object versions kept 30 days); CloudFront serves `public/*`, which holds only approved photos' variants | `infra/s3_cloudfront.tf` |
| Email | Amazon SES over SMTP | `infra/ses_budgets.tf` (domain identity + DKIM) |
| Backups | Nightly `pg_dump` at 03:00 Philippine time to a versioned S3 bucket, expired after 30 days; an overwritten or deleted dump stays recoverable for 14 days | `deploy/backup.sh`, `deploy/bootstrap.sh`, `infra/s3_cloudfront.tf` |
| Cost alarm | AWS Budgets email at $1 and $10 actual spend | `infra/ses_budgets.tf` |
| Access | SSM Session Manager (no SSH); GitHub deploys via OIDC role; the instance role grants S3 and SES | `infra/iam.tf`, `infra/ec2.tf` |
| Images | GHCR: `ghcr.io/<owner>/wtglg-web` and `wtglg-migrate`, tags `sha-<7>` and `latest` | `.github/workflows/deploy.yml` |

**Deploy flow:** push to `main` → `CI` passes → `Deploy` builds the arm64 images and pushes them to GHCR → the job waits for
approval in the GitHub `production` environment → assumes the AWS deploy role (OIDC) → SSM Run Command on the instance
copies the `deploy/` files to `/opt/wtglg` and runs `deploy.sh` → `chmod 600 .env`, pull images, start `db`, run
migrations, `up -d`, health check `/api/health` through Caddy (it answers only `{"ok":true}` or, with HTTP 503,
`{"ok":false}`). A manual run (Actions → Deploy → Run workflow) builds only when started from `main`. Rollback = run
`deploy.sh` with an older `sha-` tag.

**Region:** `ap-northeast-1` (Tokyo) — decided 2026-12-25. Singapore (`ap-southeast-1`) is closer to the Philippines, but the owner's AWS account (new AWS experience) sits in an organization whose policy only allows Tokyo; EC2 and SSM calls in Singapore and US East are denied. Pages from Tokyo are slightly slower for PH visitors; photos come through CloudFront's edge locations, so they aren't affected. Revisit if the account restriction is lifted.
The owner's AWS CLI profile `wtggrlg` uses the same region. Keep it consistent in `terraform.tfvars` (`region`), the
GitHub variable `AWS_REGION`, and `S3_REGION` / `SMTP_HOST` in the server `.env`. (The AWS Agent Toolkit itself
runs in `us-east-1`; that is only where the toolkit service lives, not where the app runs.)

## One-time checklist

Work through these in order. Steps marked **(planned)** depend on decisions not made yet.

1. **AWS account and CLI profile**
   - Finish connecting the AWS account; note the free-plan credit expiry in the Billing console.
   - Use the named CLI profile for every AWS and Terraform command: `export AWS_PROFILE=wtggrlg`. Confirm the account
     with `aws sts get-caller-identity` before applying anything.
   - Decide the region (see above).
2. **Terraform** (`infra/`, see `infra/README.md`)
   - `cp terraform.tfvars.example terraform.tfvars`; set `domain = "wtggrlg.com"`, `alert_email`, and `region` if not
     Tokyo. Check `github_repo` matches the GitHub `owner/repo` that will deploy.
   - If the account already has a GitHub OIDC provider, set `create_github_oidc_provider = false`.
   - `terraform init`, `terraform plan -out=tfplan`, read the plan, `terraform apply tfplan`, then `terraform output`.
   - State is local by default (git-ignored). Back up `terraform.tfstate`, or enable the S3 backend in `versions.tf`.
3. **Domain and DNS (planned: buy `wtggrlg.com`)**
   - Recommended registrar: Cloudflare Registrar (at-cost pricing; DNS included).
   - A record `wtggrlg.com` → Terraform output `elastic_ip`, set to **DNS only (grey cloud)**. Caddy obtains its own
     certificate with an HTTP challenge, which needs the record to point straight at the instance, not at Cloudflare's proxy.
   - SES records from the outputs: TXT from `ses_verification_txt`, three CNAMEs from `ses_dkim_cnames` (also DNS only).
   - SPF TXT `v=spf1 include:amazonses.com ~all` and a DMARC TXT on `_dmarc` (e.g. `v=DMARC1; p=none`).
4. **SES**
   - Wait for the domain identity to show **Verified**.
   - New accounts are in the SES **sandbox** and can only email verified addresses. To test, verify the admin's address as
     an identity; before inviting moderators, request production access (SES console → Account dashboard).
   - Create SMTP credentials in the SES console (SMTP settings). They go into `SMTP_USER` / `SMTP_PASSWORD` on the server.
     (Terraform can create them with `create_ses_smtp_user = true`, but the secret then lands in Terraform state.)
5. **GitHub** (see [Security and repository settings](#security-and-repository-settings))
   - Settings → Environments → `production`: add the owner as required reviewer, limit deployment branches to `main`.
   - Settings → Secrets and variables → Actions → **Variables** (no secrets needed):
     `AWS_DEPLOY_ROLE_ARN` (output `github_deploy_role_arn`), `AWS_REGION`, `EC2_INSTANCE_ID` (output `instance_id`).
     For a **private** repo also `BUILD_RUNNER=ubuntu-latest` (the default native arm64 runner is free only for public repos).
   - Protect `main` with a branch ruleset: changes through pull requests, `CI` checks required.
   - Settings → Actions → General: require approval for workflow runs from outside collaborators.
   - Run CI once on GitHub and fix anything that only fails there.
6. **GHCR visibility**
   - After the first image build, either make the `wtglg-web` and `wtglg-migrate` packages public (they contain no
     secrets; simplest), or keep them private and put a `read:packages` token in `/opt/wtglg/ghcr.user` and
     `/opt/wtglg/ghcr.token` (chmod 600) on the instance.
7. **Server `.env`**
   - `aws ssm start-session --target <instance_id>`, then as root create `/opt/wtglg/.env` from `deploy/.env.example`
     and `chmod 600` it (`deploy.sh` also re-applies `chmod 600` on every deploy). Set `SITE_DOMAIN`, `APP_URL`,
     `BETTER_AUTH_URL` (must be `https://...`), a random `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET`
     (`openssl rand -base64 32`; at least 32 characters, not the `change-me` placeholder), `ADMIN_EMAIL`, the SES values,
     `S3_BUCKET` and `PHOTO_PUBLIC_BASE_URL` (Terraform outputs). The web container refuses to start with a weak secret
     or a non-https URL (`Insecure auth configuration: ...` in its log).
   - Check the bootstrap finished: `/var/log/wtglg-bootstrap.log`, `docker compose version`.
8. **First deploy**
   - Actions → Deploy → Run workflow (or push to `main`) and approve. The first run also issues the TLS certificate, so
     DNS must already resolve to the instance; the health check may take a minute or two.
   - Sign in at `https://wtggrlg.com/admin` with `ADMIN_EMAIL` to create the first admin.
9. **Production reference data**
   - After the first migration, load the 12 Philippine destinations and 10 categories from the `migrate` image:
     `docker compose --env-file .env -f compose.prod.yaml --profile tools run --rm migrate npx tsx scripts/seed.ts`
     (see `deploy/README.md`). It only inserts missing rows, so it is safe to re-run and never overwrites admin edits.
   - Never run the sample seed (`db:seed:sample`, places and photos) in production; it refuses `NODE_ENV=production`
     and is not in the migrate image. Further destinations and categories are added in `/admin/destinations` and
     `/admin/categories`. A destination appears publicly when it is active (it may have no places yet).
10. **After going live**
    - Test a backup restore on a scratch database once (steps in `deploy/README.md`).
    - Consider EBS snapshots (Data Lifecycle Manager) as a second backup layer.

## Security and repository settings

What the repo and infrastructure already do:

- **HTTP headers:** Caddy sends HSTS (1 year, subdomains), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`
  (Near me needs geolocation) and removes `Server`. The app sets the same headers plus a conservative
  Content-Security-Policy and no `X-Powered-By` (details in [architecture.md](architecture.md#security-and-privacy)).
- **S3 versioning:** photos bucket (noncurrent versions expire after 30 days) and backups bucket (14 days), so a deleted
  or overwritten object can be restored for a while.
- **Deploys:** a manual dispatch of `Deploy` runs only from `main`; automatic deploys follow a green `CI` run of a push.
  The AWS role trusts the GitHub `production` environment, so the environment's rules are what gate production.
- **Server secrets:** `deploy.sh` sets `/opt/wtglg/.env` to mode 600 on every deploy; the app refuses to start in
  production with a weak `BETTER_AUTH_SECRET` or a non-https `BETTER_AUTH_URL`.
- **Dependencies:** Dependabot (`.github/dependabot.yml`) opens weekly PRs for GitHub Actions, npm (`web/`) and Docker
  base images; CI's service containers use pinned versions.

**Planned at go-public** (GitHub settings, not in the repo):

- `main` protected by a ruleset: changes only through pull requests, with the `CI` checks passing.
- Environment `production`: the owner is the required reviewer, and only `main` may deploy.
- Workflow runs from outside contributors' pull requests need approval (Settings → Actions). Outside contributions are
  not accepted: such pull requests are closed, not merged.

## Cost notes

- **During the free-plan credits** the setup should be covered. Accounts opened after 15 July 2025 get up to $200 of
  credits for 6 months; older accounts keep the legacy 12-month free tier. Check the expiry in the Billing console.
- **After the credits**, `infra/README.md` estimates roughly **USD 20–25/month**: EC2 `t4g.small` ~12–15, gp3 30 GB
  ~2–3, public IPv4 ~3–4, S3 a few dollars at most, CloudFront and SES usually near zero at this scale. `t4g.micro`
  roughly halves the instance cost but is tight for Postgres + Next.js. Check the AWS Pricing Calculator for the chosen
  region; prices differ between Singapore and Tokyo.
- **Budget alerts** fire on actual spend at $1 and $10. While credits mask the bill they may fire early or not
  reflect the real baseline; adjust `budget_limit_usd` once you know it.
- **GitHub Actions:** native arm64 runners are free for public repos. A private repo builds arm64 under QEMU on
  `ubuntu-latest`, which is several times slower and uses more billed minutes.
- **Domain:** a `.com` at Cloudflare Registrar costs the registry price per year (no markup).
- Things deliberately avoided to keep cost down: RDS, load balancers, NAT gateways, Google Maps APIs.
