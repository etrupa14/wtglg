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

variable "instance_type" {
  description = "Graviton instance type. t4g.small (2 GB) recommended; t4g.micro (1 GB) is tight for Postgres + Next.js."
  type        = string
  default     = "t4g.small"
}

variable "root_volume_gb" {
  description = "Root gp3 volume size in GB (also holds Postgres data)."
  type        = number
  default     = 30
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
  description = "GitHub repo allowed to assume the deploy role (owner/name)."
  type        = string
  default     = "etrupa14/wtglg"
}

variable "github_environment" {
  description = "GitHub Environment the deploy job runs in; the OIDC subject is restricted to it."
  type        = string
  default     = "production"
}

variable "create_github_oidc_provider" {
  description = "Create the GitHub OIDC provider. Set false if the account already has one (only one allowed per URL)."
  type        = bool
  default     = true
}

variable "create_ses_smtp_user" {
  description = "Create an IAM user + access key for SES SMTP. The secret lands in Terraform state; default false: create SMTP credentials in the SES console instead."
  type        = bool
  default     = false
}

variable "budget_limit_usd" {
  description = "Monthly cost budget limit in USD. Alerts fire at actual spend of $1 and $10 regardless."
  type        = string
  default     = "10"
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
  name        = "wtglg"
  mail_domain = var.mail_domain != "" ? var.mail_domain : var.domain
  cors_origins = concat(
    ["https://${var.domain}"],
    var.extra_cors_origins,
  )
}
