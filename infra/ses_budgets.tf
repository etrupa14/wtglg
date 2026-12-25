# --- SES domain identity (DNS records are outputs) ---

resource "aws_ses_domain_identity" "mail" {
  domain = local.mail_domain
}

resource "aws_ses_domain_dkim" "mail" {
  domain = aws_ses_domain_identity.mail.domain
}

# --- AWS Budgets: real usage, credits excluded ---
# include_credit = false makes the budget track the bill BEFORE credits are applied, so alerts fire on real
# usage even while the Free plan credits keep the invoice at zero. Alerts: actual $1 and $10, actual 100% of the
# limit, forecasted 100% of the limit. Upgrade the account before credits run out (see output free_plan_reminder).

resource "aws_budgets_budget" "monthly" {
  name         = "${local.name}-monthly"
  budget_type  = "COST"
  limit_amount = var.budget_limit_usd
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_types {
    include_credit             = false
    include_refund             = false
    include_discount           = true
    include_tax                = true
    include_support            = true
    include_subscription       = true
    include_recurring          = true
    include_upfront            = true
    include_other_subscription = true
    use_amortized              = false
    use_blended                = false
  }

  # Expected spend is ~$12-13/month (Lightsail 2 GB + S3). With a $20 budget:
  # 80% (~$16) = something is growing; 100% = over budget; forecast = heading over budget.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }
}
