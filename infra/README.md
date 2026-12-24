# infra: AWS for wtglg (Terraform)

One `t4g.small` (Graviton, 2 GB) in `ap-southeast-1` running Docker Compose (web + PostGIS + Caddy), plus:
S3 photos bucket behind CloudFront (OAC, only `public/*` readable), S3 backups bucket (expiring), SES domain identity,
GitHub OIDC deploy role (SSM only, no SSH, no long-lived keys), and an AWS Budgets alarm at $1 and $10.

## Apply steps (you run these; nothing here is applied automatically)

Prereqs: Terraform >= 1.6, AWS CLI logged in to the target account (admin-ish, for this one-off setup).

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars   # set domain + alert_email
terraform init
terraform plan -out=tfplan                     # read it
terraform apply tfplan
terraform output
```

Then follow `deploy/README.md` section "First-time setup" (DNS, SES, `.env`, GitHub variables, first deploy).

Notes:
- Local state is the default. Keep `terraform.tfstate` safe (it is git-ignored), or enable the commented S3 backend in `versions.tf`.
- If the account already has a GitHub OIDC provider, set `create_github_oidc_provider = false`.
- `user_data` / AMI changes are ignored after creation so a Terraform run never replaces the box (and its database).
  To rebuild the box on purpose: `terraform apply -replace=aws_instance.web`, then restore the latest backup.
- Terraform does not manage the DNS records (your DNS lives elsewhere); it outputs what to create.

## Rough monthly cost after credits run out

Assumptions: 1 instance running 24/7, ~30 GB gp3, 1 Elastic IP, low traffic (a few thousand visits/month, some GB of photos),
SES at hobby volume. Ranges only; check the AWS Pricing Calculator for ap-southeast-1 before relying on them.

| Item | Rough range (USD/month) |
| --- | --- |
| EC2 t4g.small (t4g.micro is about half) | ~12-15 |
| EBS gp3 30 GB | ~2-3 |
| Public IPv4 address (EC2 + EIP are billed per hour) | ~3-4 |
| S3 photos + backups | under ~1-3 at small scale |
| CloudFront | usually inside the always-free allowance at this scale |
| SES | cents at hobby volume |
| Budgets, SSM, IAM, OIDC | free |
| Data transfer out from EC2 | small; first 100 GB/month is free across AWS |
| **Total** | **roughly 20-25**, lower with t4g.micro |

With the free-plan credits this is covered for the credit period (check expiry in the Billing console).
Note: Budgets alerts at $1 / $10 are on actual spend and may fire immediately while credits mask the real bill
(see the Budgets decision in the report; adjust `budget_limit_usd` or the thresholds once you know the baseline).
