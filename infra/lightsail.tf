# One Lightsail instance (2 GB bundle, x86_64) with a static IP. Replaces the former EC2 t4g.small.
# Firewall: 80/443 open to the world; 22 only for the Lightsail browser SSH client (plus any CIDRs you list).
# Deploys are PULLED by a systemd timer on the box (deploy/poll.sh), so no inbound deploy access is needed.

resource "aws_lightsail_instance" "web" {
  name              = "${local.name}-web"
  availability_zone = var.availability_zone
  blueprint_id      = var.blueprint_id
  bundle_id         = var.bundle_id
  ip_address_type   = "dualstack"

  # Automatic snapshots (add_on) are deliberately NOT enabled: nightly pg_dump goes to S3.
  # Enabling them would add a small per-GB-month snapshot charge.

  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    backup_bucket = aws_s3_bucket.backups.bucket
    region        = var.region
    github_repo   = var.github_repo
    ghcr_owner    = lower(split("/", var.github_repo)[0])
    bootstrap     = file("${path.module}/../deploy/bootstrap.sh")
  })

  lifecycle {
    # Never replace the box (and its Postgres data) because user-data or the blueprint changed.
    ignore_changes = [user_data, blueprint_id]
  }
}

resource "aws_lightsail_static_ip" "web" {
  name = "${local.name}-web-ip"
}

# A static IP is free while attached to an instance; unattached it is billed. Terraform keeps them together.
resource "aws_lightsail_static_ip_attachment" "web" {
  static_ip_name = aws_lightsail_static_ip.web.name
  instance_name  = aws_lightsail_instance.web.name
}

resource "aws_lightsail_instance_public_ports" "web" {
  instance_name = aws_lightsail_instance.web.name

  port_info {
    protocol          = "tcp"
    from_port         = 80
    to_port           = 80
    cidrs             = ["0.0.0.0/0"]
    ipv6_cidrs        = ["::/0"]
    cidr_list_aliases = []
  }

  port_info {
    protocol          = "tcp"
    from_port         = 443
    to_port           = 443
    cidrs             = ["0.0.0.0/0"]
    ipv6_cidrs        = ["::/0"]
    cidr_list_aliases = []
  }

  port_info {
    protocol          = "udp"
    from_port         = 443
    to_port           = 443
    cidrs             = ["0.0.0.0/0"]
    ipv6_cidrs        = ["::/0"]
    cidr_list_aliases = []
  }

  # SSH: the Lightsail browser client only (alias), plus var.ssh_allowed_cidrs (default none).
  # After the first apply, confirm in the console (Networking > IPv4 Firewall) that 22 is NOT "Any IPv4 address".
  port_info {
    protocol          = "tcp"
    from_port         = 22
    to_port           = 22
    cidrs             = var.ssh_allowed_cidrs
    ipv6_cidrs        = []
    cidr_list_aliases = ["lightsail-connect"]
  }
}
