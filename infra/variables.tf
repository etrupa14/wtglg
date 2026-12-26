variable "region" {
  description = "AWS region. Tokyo: the owner account (new AWS experience) only allows ap-northeast-1; Singapore is blocked by its organization policy."
  type        = string
  default     = "ap-northeast-1"
}

variable "domain" {
  description = "Public site domain served by Caddy on the instance, e.g. wtglg.example.com."
  type        = string
}

variable "mail_domain" {
  description = "Domain verified in SES for sending (From address domain). Defaults to var.domain."
  type        = string
  default     = ""
}

variable "alert_email" {
  description = "Email that receives AWS Budgets alerts."
  type        = string
}

variable "availability_zone" {
  description = "Lightsail availability zone (must be in var.region)."
  type        = string
  default     = "ap-northeast-1a"
}

variable "bundle_id" {
  description = "Lightsail bundle. small_3_0 = 2 GB RAM, 2 vCPU, 60 GB SSD, 3 TB transfer, IPv4 included (x86_64, about USD 12/month list price in ap-northeast-1; verified with `aws lightsail get-bundles`)."
  type        = string
  default     = "small_3_0"
}

variable "blueprint_id" {
  description = "Lightsail OS image. Amazon Linux 2023 (deploy/bootstrap.sh uses dnf). Ignored after creation."
  type        = string
  default     = "amazon_linux_2023"
}

variable "ssh_allowed_cidrs" {
  description = "Extra IPv4 CIDRs allowed to reach port 22 (e.g. your home IP as x.x.x.x/32). Default none: only the Lightsail browser SSH client can connect."
  type        = list(string)
  default     = []
}

variable "extra_cors_origins" {
  description = "Additional origins allowed to PUT photos (e.g. http://localhost:3000 for testing against prod bucket)."
  type        = list(string)
  default     = []
}

variable "backup_retention_days" {
  description = "Days before DB backups expire (S3 lifecycle)."
  type        = number
  default     = 30
}

variable "github_repo" {
  description = "GitHub repo (owner/name) that publishes the images. The server pulls ghcr.io/<owner>/wtglg-web and fetches deploy files from this repo."
  type        = string
  default     = "etrupa14/wtglg"
}

variable "create_ses_smtp_user" {
  description = "Create an IAM user + access key for SES SMTP. The secret lands in Terraform state; default false: create SMTP credentials in the SES console instead."
  type        = bool
  default     = false
}

variable "budget_limit_usd" {
  description = "Monthly cost budget limit in USD. Credits are EXCLUDED from the budget, so alerts reflect real usage."
  type        = string
  default     = "20"
}

variable "free_plan_credits_expire_on" {
  description = "Date the AWS Free plan credits expire. Only used for the free_plan_reminder output; upgrade to a paid plan before this date or the account is suspended."
  type        = string
  default     = "2027-06-24"
}

variable "environment" {
  description = "Value for the env tag."
  type        = string
  default     = "prod"
}

variable "owner" {
  description = "Value for the owner tag."
  type        = string
  default     = "etrupa14"
}

locals {
  name        = "wtggrlg"
  mail_domain = var.mail_domain != "" ? var.mail_domain : var.domain
  cors_origins = concat(
    ["https://${var.domain}"],
    var.extra_cors_origins,
  )
}
