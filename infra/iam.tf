# --- Server IAM user (Lightsail has no instance profiles) ---
# Least privilege: photos bucket + backups bucket + invalidating the photo CloudFront distribution only. The app sends mail over SES SMTP (credentials made in the
# SES console), so this user has no SES permissions. NO access key is created here, on purpose: keys created by
# Terraform live in state. The owner creates one in the IAM console and puts it in the server .env
# (S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY). See deploy/README.md.

resource "aws_iam_user" "server" {
  name = "${local.name}-server"
}

data "aws_iam_policy_document" "server" {
  statement {
    sid       = "PhotosList"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.photos.arn]
  }
  statement {
    sid       = "PhotosObjects"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload"]
    resources = ["${aws_s3_bucket.photos.arn}/*"]
  }
  statement {
    # The app invalidates the CDN cache when a photo is removed (env CLOUDFRONT_DISTRIBUTION_ID).
    sid       = "PhotosInvalidate"
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [aws_cloudfront_distribution.photos.arn]
  }
  statement {
    # Write for nightly dumps; list/get so you can restore from the box.
    sid       = "BackupsObjects"
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["${aws_s3_bucket.backups.arn}/db/*"]
  }
  statement {
    sid       = "BackupsList"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.backups.arn]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["db/*", "db/"]
    }
  }
}

resource "aws_iam_user_policy" "server" {
  name   = "${local.name}-server"
  user   = aws_iam_user.server.name
  policy = data.aws_iam_policy_document.server.json
}

# --- Optional SES SMTP user (SES SMTP needs IAM-user-derived credentials, not role credentials) ---

resource "aws_iam_user" "ses_smtp" {
  count = var.create_ses_smtp_user ? 1 : 0
  name  = "${local.name}-ses-smtp"
}

data "aws_iam_policy_document" "ses_smtp" {
  statement {
    actions   = ["ses:SendRawEmail"]
    resources = ["*"]
  }
}

resource "aws_iam_user_policy" "ses_smtp" {
  count  = var.create_ses_smtp_user ? 1 : 0
  name   = "send-only"
  user   = aws_iam_user.ses_smtp[0].name
  policy = data.aws_iam_policy_document.ses_smtp.json
}

resource "aws_iam_access_key" "ses_smtp" {
  count = var.create_ses_smtp_user ? 1 : 0
  user  = aws_iam_user.ses_smtp[0].name
}
