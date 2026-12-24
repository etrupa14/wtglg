#!/usr/bin/env bash
# EC2 user-data for Amazon Linux 2023 (arm64). Terraform prepends `export BACKUP_BUCKET=... AWS_REGION=...`.
# Safe to re-run by hand as root. Does NOT create /opt/wtglg/.env (secrets): see deploy/README.md.
set -euo pipefail
exec > >(tee -a /var/log/wtglg-bootstrap.log) 2>&1

COMPOSE_VERSION="${COMPOSE_VERSION:-v2.39.1}"
BACKUP_BUCKET="${BACKUP_BUCKET:-}"
AWS_REGION="${AWS_REGION:-ap-southeast-1}"

# --- Docker + compose plugin ---
dnf install -y docker
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
JSON
systemctl enable --now docker

PLUGDIR=/usr/local/lib/docker/cli-plugins
mkdir -p "$PLUGDIR"
if [ ! -x "$PLUGDIR/docker-compose" ]; then
  BASE="https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}"
  curl -fsSL "$BASE/docker-compose-linux-aarch64" -o /tmp/docker-compose
  curl -fsSL "$BASE/docker-compose-linux-aarch64.sha256" -o /tmp/docker-compose.sha256
  (cd /tmp && echo "$(cut -d' ' -f1 docker-compose.sha256)  docker-compose" | sha256sum -c -)
  install -m 0755 /tmp/docker-compose "$PLUGDIR/docker-compose"
fi
docker compose version

# --- App directory + host config read by backup.sh ---
mkdir -p /opt/wtglg
chmod 750 /opt/wtglg
cat > /opt/wtglg/host.env <<HOSTENV
BACKUP_BUCKET=${BACKUP_BUCKET}
AWS_REGION=${AWS_REGION}
HOSTENV

# --- 2 GB swap (2 GB RAM box; protects against OOM kills) ---
if [ ! -f /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile
  mkswap /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon -a || true
echo 'vm.swappiness=10' > /etc/sysctl.d/90-wtglg.conf
sysctl -p /etc/sysctl.d/90-wtglg.conf

# --- Nightly backup timer, 03:00 Philippine time (19:00 UTC) ---
cat > /etc/systemd/system/wtglg-backup.service <<'UNIT'
[Unit]
Description=wtglg nightly Postgres backup to S3
After=docker.service

[Service]
Type=oneshot
ExecStart=/opt/wtglg/backup.sh
UNIT
cat > /etc/systemd/system/wtglg-backup.timer <<'UNIT'
[Unit]
Description=wtglg nightly backup

[Timer]
OnCalendar=*-*-* 19:00:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now wtglg-backup.timer

echo "Bootstrap done. Next: create /opt/wtglg/.env, then run the Deploy workflow."
