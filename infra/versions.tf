terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.81, < 7.0"
    }
  }

  # Remote state is optional. Local state works for a solo owner, but back up terraform.tfstate.
  # To use S3 state with locking, create a bucket by hand, then uncomment and run `terraform init -migrate-state`.
  # backend "s3" {
  #   bucket       = "YOUR-TFSTATE-BUCKET"
  #   key          = "wtglg/terraform.tfstate"
  #   region       = "ap-northeast-1"
  #   use_lockfile = true
  #   encrypt      = true
  # }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      env        = var.environment
      service    = "wtggrlg"
      owner      = var.owner
      managed_by = "terraform"
    }
  }
}

# CloudFront is global but its metrics/billing live in us-east-1; no extra provider is needed here
# because we use no ACM certificate (the default *.cloudfront.net domain is used for photos).

data "aws_caller_identity" "current" {}
