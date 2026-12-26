# Deployment

**Status: not deployed yet.** The AWS account is being connected, the domain `wtggrlg.com` is not registered, and the CI
and Deploy workflows have not run on GitHub yet. Everything below is ready in the repo but untested end to end.

Detailed runbooks (keep these as the source of truth for commands):

- [`infra/README.md`](../infra/README.md): Terraform apply steps and the monthly cost table
- [`deploy/README.md`](../deploy/README.md): first-time setup, deploy, rollback, backups and restore, rotating secrets, logs

## What production looks like

| Piece | Where | Defined in |
|---|---|---|
| App (Next.js standalone, amd64) | Container `web` on one Lightsail 2 GB instance (`small_3_0`, 2 vCPU, x86_64) with a static IP | `web/Dockerfile` (target `runner`), `deploy/compose.prod.yaml`, `infra/lightsail.tf` |
| Database (Postgres 17 + PostGIS) | Container `db` on the same instance, data on the instance's 60 GB SSD | `deploy/compose.prod.yaml` |
| HTTPS | Container `caddy`, automatic Let's Encrypt certificate for `SITE_DOMAIN`; adds the security headers and sets `X-Forwarded-For` for the app | `deploy/Caddyfile` |
| Migrations | One-off container from the `migrate` image, run by every deploy | `web/Dockerfile` (target `migrate`), `deploy/deploy.sh` |
| Photos | Private, versioned S3 bucket (old object versions kept 30 days); CloudFront serves `public/*`, which holds only approved photos' variants | `infra/s3_cloudfront.tf` |
| Email | Amazon SES over SMTP | `infra/ses_budgets.tf` (domain identity + DKIM) |
| Backups | Nightly `pg_dump` at 03:00 Philippine time to a versioned S3 bucket, expired after 30 days; an overwritten or deleted dump stays recoverable for 14 days. Lightsail automatic snapshots are off | `deploy/backup.sh`, `deploy/bootstrap.sh`, `infra/s3_cloudfront.tf` |
| Cost alarm | AWS Budgets, credits excluded: email at actual 80% and 100%, and forecasted 100%, of the $20 monthly limit | `infra/ses_budgets.tf` |
| Access | Lightsail browser SSH only (port 22 limited to the Lightsail client). The server reaches S3 with the keys of a bucket-only IAM user (`wtggrlg-server`, key created by hand, kept in the server `.env`). No cloud credentials in GitHub | `infra/iam.tf`, `infra/lightsail.tf` |
| Images | GHCR: `ghcr.io/<owner>/wtglg-web` and `wtglg-migrate`, tags `sha-<7>` and `production` | `.github/workflows/deploy.yml` |

**Deploy flow (pull model):** push to `main` → `CI` passes → `Deploy` builds the amd64 images and pushes them to GHCR as
`sha-<7>` → the `promote` job waits for approval in the GitHub `production` environment → it re-tags the same digests as
`:production` → within 5 minutes a systemd timer on the instance (`deploy/poll.sh`) notices, fetches the `deploy/` files for
that commit from GitHub, and runs `deploy.sh`: `chmod 600 .env`, pull images, start `db`, run migrations, `up -d`, health
check `/api/health` through Caddy (it answers only `{"ok":true}` or, with HTTP 503, `{"ok":false}`). A manual run
(Actions → Deploy → Run workflow) builds only when started from `main`. Rollback = run the workflow with `rollback_sha`
(re-promotes an older build, with approval), or `deploy.sh` with an older `sha-` tag on the box (after `touch .pause`).
Why pull rather than SSH from GitHub Actions: no inbound deploy path and no deploy key to protect; the approval gate still
decides what can reach the server. Cost: up to 5 minutes of delay and no server result in the Actions UI.

**Region:** `ap-northeast-1` (Tokyo) — decided 2026-12-25. Singapore (`ap-southeast-1`) is closer to the Philippines, but the owner's AWS account (new AWS experience) sits in an organization whose policy only allows Tokyo (an SCP); calls in Singapore and US East are denied. Pages from Tokyo are slightly slower for PH visitors; photos come through CloudFront's edge locations, so they aren't affected. Revisit if the account restriction is lifted.
The owner's AWS CLI profile `wtggrlg` uses the same region. Keep it consistent in `terraform.tfvars` (`region`)
and `S3_REGION` / `SMTP_HOST` in the server `.env`. (The AWS Agent Toolkit itself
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
   - The account is on the AWS Free plan with credits expiring **2027-06-24**; upgrade to a paid plan before then or the
     account is suspended (`terraform output free_plan_reminder`).
   - `terraform init`, `terraform plan -out=tfplan`, read the plan, `terraform apply tfplan`, then `terraform output`.
   - State is local by default (git-ignored). Back up `terraform.tfstate`, or enable the S3 backend in `versions.tf`.
3. **Domain and DNS (planned: buy `wtggrlg.com`)**
   - Recommended registrar: Cloudflare Registrar (at-cost pricing; DNS included).
   - A record `wtggrlg.com` → Terraform output `static_ip`, set to **DNS only (grey cloud)**. Caddy obtains its own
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
   - No variables or secrets are needed: the workflow has no cloud credentials (the server pulls). The repo must stay
     public so the server can download the `deploy/` files and (if the packages are public) pull the images.
   - Protect `main` with a branch ruleset: changes through pull requests, `CI` checks required.
   - Settings → Actions → General: require approval for workflow runs from outside collaborators.
   - Run CI once on GitHub and fix anything that only fails there.
6. **GHCR visibility**
   - After the first image build, either make the `wtglg-web` and `wtglg-migrate` packages public (they contain no
     secrets; simplest), or keep them private and put a `read:packages` token in `/opt/wtglg/ghcr.user` and
     `/opt/wtglg/ghcr.token` (chmod 600) on the instance.
7. **Server `.env`**
   - First create an access key for the IAM user `wtggrlg-server` (output `server_iam_user`) in the IAM console
     ("Application running outside AWS"). Terraform deliberately does not create it, so the secret never enters state.
   - Lightsail console → Instance → Connect (browser SSH), then as root create `/opt/wtglg/.env` from `deploy/.env.example`
     and `chmod 600` it (`deploy.sh` also re-applies `chmod 600` on every deploy). Set `S3_ACCESS_KEY_ID` /
     `S3_SECRET_ACCESS_KEY` (that key; `backup.sh` reads them too), `SITE_DOMAIN`, `APP_URL`,
     `BETTER_AUTH_URL` (must be `https://...`), a random `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET`
     (`openssl rand -base64 32`; at least 32 characters, not the `change-me` placeholder), `ADMIN_EMAIL`, the SES values,
     `S3_BUCKET`, `PHOTO_PUBLIC_BASE_URL` and `CLOUDFRONT_DISTRIBUTION_ID` (Terraform outputs `photos_bucket`,
     `photo_public_base_url`, `cloudfront_distribution_id`; the last lets the app invalidate removed photos). The web container refuses to start with a weak secret
     or a non-https URL (`Insecure auth configuration: ...` in its log).
   - Check the bootstrap finished: `/var/log/wtglg-bootstrap.log`, `docker compose version`.
8. **First deploy**
   - Actions → Deploy → Run workflow (or push to `main`) and approve. The server picks the release up within 5 minutes
     (`journalctl -u wtglg-poll -f`, or `systemctl start wtglg-poll`). The first run also issues the TLS certificate, so
     DNS must already resolve to the instance; the health check may take a minute or two.
   - Sign in at `https://wtggrlg.com/admin` with `ADMIN_EMAIL` to create the first admin.
9. **Production reference data**
   - After the first migration, load the 25 reference cities (Luzon and Visayas, densest first) and 10 categories from the `migrate` image:
     `cd /opt/wtglg && docker compose --env-file .env --env-file .release -f compose.prod.yaml --profile tools run --rm migrate npx tsx scripts/seed.ts`
     (see `deploy/README.md`). It only inserts missing rows, so it is safe to re-run and never overwrites admin edits.
   - Never run the sample seed (`db:seed:sample`, places and photos) in production; it refuses `NODE_ENV=production`
     and is not in the migrate image. Further destinations and categories are added in `/admin/destinations` and
     `/admin/categories`. A destination appears publicly when it is active (it may have no places yet).
10. **After going live**
    - Test a backup restore on a scratch database once (steps in `deploy/README.md`).
    - Consider Lightsail automatic snapshots as a second backup layer (off by default; small extra storage charge).
    - Before 2027-06-24: upgrade the AWS account from the Free plan to a paid plan.

## Lightsail vs EC2 decision (2026-12-26)

**Decision:** host on one Lightsail 2 GB instance (bundle `small_3_0`, Amazon Linux 2023) instead of EC2 `t4g.small`.

Reasons:
- About half the cost: ≈ $11.77/month against ≈ $22.50 (EC2 compute + gp3 + public IPv4), with 60 GB SSD, 3 TB transfer and
  the IPv4 address included. Same 2 GB RAM as before, so the container limits in `compose.prod.yaml` are unchanged.
- Fixed, predictable price, which suits a $20 budget.
- Nothing in the app depends on EC2: Postgres is a container, photos are S3, mail is SES SMTP.

Consequences:
- **x86_64, not ARM.** Lightsail bundles are x86_64, so images are built `linux/amd64` on plain `ubuntu-latest`
  (simpler than arm runners or QEMU). The Dockerfile is multi-arch capable; only the build platform changed.
- **No instance profiles, no SSM.** S3 access uses an IAM user's access key held in the server `.env`, and deploys use a
  pull model instead of SSM Run Command (details above). The GitHub OIDC provider and deploy role were removed.
- **Less AWS integration:** no IMDS/EBS encryption controls or security groups; the Lightsail firewall is simpler.
- **Snapshots** are not enabled; S3 dumps remain the backup.
- Revisit if the app outgrows 2 GB or needs RDS, load balancers or autoscaling; migration path is a new EC2 instance plus a
  backup restore.

## Security and repository settings

What the repo and infrastructure already do:

- **HTTP headers:** Caddy sends HSTS (1 year, subdomains), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`
  (Near me needs geolocation) and removes `Server`. The app sets the same headers plus a conservative
  Content-Security-Policy and no `X-Powered-By` (details in [architecture.md](architecture.md#security-and-privacy)).
- **S3 versioning:** photos bucket (noncurrent versions expire after 30 days) and backups bucket (14 days), so a deleted
  or overwritten object can be restored for a while.
- **Deploys:** a manual dispatch of `Deploy` runs only from `main`; automatic builds follow a green `CI` run of a push.
  The `promote` job (the only thing that moves the `:production` tag the server follows) runs in the GitHub `production`
  environment, so the environment's rules are what gate production. The workflow holds no cloud credentials, and no
  inbound port is used for deploys. The server runs the `deploy/` scripts of the promoted commit from the public repo, so
  anyone who can merge to `main` plus approve the environment controls what runs as root there: keep both locked down.
- **Server AWS key:** the IAM user `wtggrlg-server` can only read/write the photos bucket and write/read `db/` in the
  backups bucket. Its key sits in the server `.env` (mode 600) and is not in Terraform state.
- **Firewall:** 80 and 443 public; 22 only for the Lightsail browser SSH client (plus any `ssh_allowed_cidrs`).
- **Server secrets:** `deploy.sh` sets `/opt/wtglg/.env` to mode 600 on every deploy; the app refuses to start in
  production with a weak `BETTER_AUTH_SECRET` or a non-https `BETTER_AUTH_URL`.
- **Dependencies:** Dependabot (`.github/dependabot.yml`) opens weekly PRs for GitHub Actions, npm (`web/`) and Docker
  base images; CI's service containers use pinned versions.

**Planned at go-public** (GitHub settings, not in the repo):

- `main` protected by a ruleset: changes only through pull requests, with the `CI` checks passing.
- Environment `production`: the owner is the required reviewer, and only `main` may deploy.
- Workflow runs from outside contributors' pull requests need approval (Settings → Actions). Outside contributions are
  not accepted: such pull requests are closed, not merged.

## Bots and cost

What can cost money, and what caps it:

| Risk | Protection |
|---|---|
| Hammering the site (server load; Lightsail transfer beyond 3 TB is billed per GB) | `web/src/proxy.ts` counts every request per address, files included: 1,200 a minute and 40,000 a day, then 429 (`web/src/lib/traffic-limit.ts`). In memory, so it resets on restart |
| Faking the visitor address to dodge limits | Caddy sends the app one address it determined itself. `CF-Connecting-IP` counts only from Cloudflare's own ranges |
| Upload abuse (S3 storage) | 10 photos per hour per visitor and per address; exact size signed into the upload link, 15 MB at most; unfinished uploads removed after a day |
| AI training crawlers | Asked to stay out in `robots.txt`; search engines and AI search stay welcome |
| Photo downloads through CloudFront | **Open:** billed by usage, no per-address limit. Watch the budget emails |
| Botnets with many addresses | **Open until Cloudflare's proxy is on** |

The budget only sends emails; it doesn't stop anything.

**While the AWS account is on the Free plan,** usage draws down credits instead of billing a card, and running out suspends the
account. **When upgrading to a paid plan,** put the photos distribution on CloudFront's flat-rate Free plan ($0, no overage
charges; needs a WAF web ACL). Accounts still on the AWS Free Tier aren't eligible for it.

**Turning on Cloudflare's proxy** (after the first deploy has its certificate): SSL/TLS mode **Full (strict)**, then switch the
`wtggrlg.com` A record to Proxied. Caddy already trusts Cloudflare's ranges; if they change
(<https://www.cloudflare.com/ips/>), update `deploy/Caddyfile`. The server's own address still answers directly until the
Lightsail firewall allows only Cloudflare on 80/443.

## Cost notes

- **Free plan:** the account has a $100 credit that **expires 2027-06-24**. After that the account is suspended unless it
  is upgraded to a paid plan. Upgrade before the date (Billing console); `terraform output free_plan_reminder` repeats this.
- **Monthly cost (Tokyo, list prices):**

  | Item | Lightsail (chosen) | EC2 (previous plan) |
  |---|---|---|
  | Compute | 2 GB bundle, 2 vCPU: $0.01612/h | t4g.small: $0.0216/h |
  | Disk | 60 GB SSD included | gp3 $0.096/GB-month |
  | Public IPv4 | included (static IP free while attached) | $0.005/h |
  | Transfer | 3 TB included | first 100 GB/month free across AWS, then per GB |
  | **Server total** | **≈ $11.77/month** | **≈ $22.50/month** |

  S3, CloudFront and SES are usage based and small at this scale (not estimated here); Budgets and IAM are free.
- **Budget alerts** exclude credits, so they show real usage even while the credits hide the bill. Limit $20 per month
  (`budget_limit_usd`); emails at actual 80% (~$16) and 100%, and forecasted 100%. Normal spend (~$12-13) stays quiet;
  an email means something is growing.
- **GitHub Actions:** images are built amd64 on `ubuntu-latest` (native, no QEMU); free minutes for public repos.
- **Snapshots:** Lightsail automatic snapshots are not enabled (backups go to S3); enabling them adds a small per-GB-month
  storage charge.
- **Domain:** a `.com` at Cloudflare Registrar costs the registry price per year (no markup).
- Things deliberately avoided to keep cost down: RDS, load balancers, NAT gateways, Google Maps APIs.
