output "instance_name" {
  description = "Lightsail instance name (shell: Lightsail console > Instances > wtggrlg-web > Connect)."
  value       = aws_lightsail_instance.web.name
}

output "static_ip" {
  description = "Point the A record for the site domain here."
  value       = aws_lightsail_static_ip.web.ip_address
}

output "cloudfront_domain" {
  description = "CloudFront domain for processed photos."
  value       = aws_cloudfront_distribution.photos.domain_name
}

output "cloudfront_distribution_id" {
  description = "Value for CLOUDFRONT_DISTRIBUTION_ID (the app invalidates removed photos)."
  value       = aws_cloudfront_distribution.photos.id
}

output "photo_public_base_url" {
  description = "Value for PHOTO_PUBLIC_BASE_URL (object keys under public/ are served at <base>/public/...)."
  value       = "https://${aws_cloudfront_distribution.photos.domain_name}"
}

output "photos_bucket" {
  description = "Value for S3_BUCKET."
  value       = aws_s3_bucket.photos.bucket
}

output "backups_bucket" {
  value = aws_s3_bucket.backups.bucket
}

output "server_iam_user" {
  description = "IAM user for the server's S3 access. Create ONE access key for it in the IAM console and put it in the server .env as S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY (never in Terraform)."
  value       = aws_iam_user.server.name
}

output "free_plan_reminder" {
  description = "Do not forget."
  value       = "AWS Free plan credits expire ${var.free_plan_credits_expire_on}. Upgrade the account to a paid plan before then (Billing console > Free plan), or the account is suspended and the site goes down."
}

output "ses_verification_txt" {
  description = "Create TXT record _amazonses.<mail domain> with this value."
  value = {
    name  = "_amazonses.${local.mail_domain}"
    type  = "TXT"
    value = aws_ses_domain_identity.mail.verification_token
  }
}

output "ses_dkim_cnames" {
  description = "Create these three CNAME records for DKIM."
  value = [
    for t in aws_ses_domain_dkim.mail.dkim_tokens : {
      name  = "${t}._domainkey.${local.mail_domain}"
      type  = "CNAME"
      value = "${t}.dkim.amazonses.com"
    }
  ]
}

output "ses_smtp_username" {
  description = "Only when create_ses_smtp_user = true."
  value       = var.create_ses_smtp_user ? aws_iam_access_key.ses_smtp[0].id : null
}

output "ses_smtp_password" {
  description = "Only when create_ses_smtp_user = true. Derived SMTP password (sensitive)."
  value       = var.create_ses_smtp_user ? aws_iam_access_key.ses_smtp[0].ses_smtp_password_v4 : null
  sensitive   = true
}
