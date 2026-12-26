# infra: AWS for wtglg (Terraform)

One Lightsail instance (2 GB bundle `small_3_0`, x86_64, Amazon Linux 2023) in `ap-northeast-1` with a static IP,
running Docker Compose (web + PostGIS + Caddy), plus: S3 photos bucket behind CloudFront (OAC, only `public/*` readable),
S3 backups bucket (expiring), SES domain identity, a least-privilege IAM user for the server's S3 access, and an AWS
Budgets alarm that ignores credits. No deploy credentials exist anywhere: the server pulls releases (see `deploy/README.md`).

Region must stay `ap-northeast-1`: the account's SCP denies other regions.

## Setup steps (you run these; nothing here is run automatically)

Prereqs: Terraform >= 1.6, AWS CLI logged in to the target account (`export AWS_PROFILE=wtggrlg`).

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars   # set domain + alert_email
terraform init
terraform plan -out=tfplan                     # read it
terraform apply tfplan
terraform output
```

Then follow `deploy/README.md` section "First-time setup" (DNS, SES, IAM access key, `.env`, first release).

Notes:
- Local state is the default. Keep `terraform.tfstate` safe (it is git-ignored), or enable the commented S3 backend in `versions.tf`.
- **No access key is created by Terraform.** The `wtggrlg-server` IAM user exists with its policy; you create the key in the IAM
  console and paste it into the server `.env`. That keeps the secret out of state.
- Firewall (`lightsail.tf`): 80, 443/tcp, 443/udp open; 22 only for the Lightsail browser SSH client (alias
  `lightsail-connect`) plus anything in `ssh_allowed_cidrs` (default none). After the first apply, open Lightsail >
  Instance > Networking and confirm 22 does not say "Any IPv4 address".
- `user_data` / blueprint changes are ignored after creation so a Terraform run never replaces the box (and its database).
  To rebuild on purpose: replace `aws_lightsail_instance.web` (`terraform apply -replace=...`), then restore the latest backup.
- The static IP is free while attached. Terraform manages the attachment; if you ever remove only the instance, delete or
  re-attach the static IP, because an unattached one is billed.
- Terraform does not manage DNS (it lives elsewhere); it outputs the records to create.
- Automatic snapshots (Lightsail add-on) are intentionally off: the nightly `pg_dump` to S3 is the backup. Turning them
  on later adds a small per-GB-month charge for snapshot storage (check the Lightsail pricing page); a snapshot also
  restores the whole disk quickly, which `pg_dump` does not.
- `terraform output free_plan_reminder`: the account is on the AWS Free plan with credits expiring **2027-06-24**. Upgrade to
  a paid plan before then or the account is suspended and the site goes down.

## Budgets

`aws_budgets_budget.monthly` excludes credits (`include_credit = false`), so alerts reflect real usage even while the credits
keep the invoice at zero. Monthly limit is `budget_limit_usd` (default 20). Emails go to `alert_email` at: actual 80% (~$16),
actual 100% and forecasted 100% of the limit. Normal spend (~$12-13) stays quiet. Raise the limit if you add services.

## Rough monthly cost (Tokyo, list prices)

| Item | USD/month |
| --- | --- |
| Lightsail 2 GB bundle (2 vCPU, 60 GB SSD, 3 TB transfer, IPv4 included), $0.01612/h | ~11.77 |
| Static IP while attached | 0 |
| S3 photos + backups, CloudFront, SES | usage based; small at hobby scale (not estimated here) |
| Budgets, IAM | free |
| **Total (server)** | **~11.77** plus a few dollars of S3 at most |

The same box on EC2 (t4g.small + gp3 + public IPv4) was about 22.50, so this saves roughly 10.7 per month.
See `docs/deployment.md` for the decision record.
