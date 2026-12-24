output "instance_id" {
  description = "EC2 instance id -> GitHub variable EC2_INSTANCE_ID."
  value       = aws_instance.web.id
}

output "elastic_ip" {
  description = "Point the A record for the site domain here."
  value       = aws_eip.web.public_ip
}

output "cloudfront_domain" {
  description = "CloudFront domain for processed photos."
  value       = aws_cloudfront_distribution.photos.domain_name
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

output "github_deploy_role_arn" {
  description = "-> GitHub variable AWS_DEPLOY_ROLE_ARN."
  value       = aws_iam_role.github_deploy.arn
}

output "instance_role_arn" {
  value = aws_iam_role.instance.arn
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
