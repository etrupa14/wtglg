#!/usr/bin/env bash
# Lightsail launch script for Amazon Linux 2023 (x86_64). Terraform prepends
# `export BACKUP_BUCKET=... AWS_REGION=... GITHUB_REPO=... GHCR_OWNER=...`.
# Safe to re-run by hand as root. Does NOT create /opt/wtglg/.env (secrets): see deploy/README.md.
set -euo pipefail
exec > >(tee -a /var/log/wtglg-bootstrap.log) 2>&1

COMPOSE_VERSION="${COMPOSE_VERSION:-v2.39.1}"
BACKUP_BUCKET="${BACKUP_BUCKET:-}"
AWS_REGION="${AWS_REGION:-ap-northeast-1}"
GITHUB_REPO="${GITHUB_REPO:?GITHUB_REPO (owner/name) is required}"
GHCR_OWNER="${GHCR_OWNER:?GHCR_OWNER (lowercase owner) is required}"

# --- Docker + compose plugin ---
dnf install -y docker
command -v aws >/dev/null || dnf install -y awscli-2   # used by backup.sh
command -v flock >/dev/null || dnf install -y util-linux
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
JSON
systemctl enable --now docker

PLUGDIR=/usr/local/lib/docker/cli-plugins
mkdir -p "$PLUGDIR"
if [ ! -x "$PLUGDIR/docker-compose" ]; then
  BASE="https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}"
  curl -fsSL "$BASE/docker-compose-linux-x86_64" -o /tmp/docker-compose
  curl -fsSL "$BASE/docker-compose-linux-x86_64.sha256" -o /tmp/docker-compose.sha256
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
GITHUB_REPO=${GITHUB_REPO}
GHCR_OWNER=${GHCR_OWNER}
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

# --- Deploy poller: every 5 min, deploy whatever the :production image tag points at (see poll.sh) ---
# poll.sh and the other deploy files are fetched from GitHub at the promoted commit; the first run
# installs them. Until /opt/wtglg/.env exists, the poller does nothing.
cat > /etc/systemd/system/wtglg-poll.service <<'UNIT'
[Unit]
Description=wtglg deploy poller (pull :production from GHCR)
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/opt/wtglg/poll.sh
TimeoutStartSec=25min
UNIT
cat > /etc/systemd/system/wtglg-poll.timer <<'UNIT'
[Unit]
Description=wtglg deploy poller

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT

# Seed poll.sh (later versions arrive with each deploy bundle). Set POLL_REF to a commit SHA to pin this first download
# (export it before running, or add it to the Terraform-generated exports). Default is `main`: trust-on-first-use of
# whatever is on main at boot; every later poll.sh comes from the commit of an approved release.
POLL_REF="${POLL_REF:-main}"
if [ ! -x /opt/wtglg/poll.sh ]; then
  curl -fsSL "https://raw.githubusercontent.com/${GITHUB_REPO}/${POLL_REF}/deploy/poll.sh" -o /opt/wtglg/poll.sh \
    && bash -n /opt/wtglg/poll.sh && chmod 750 /opt/wtglg/poll.sh \
    || echo "WARNING: could not fetch poll.sh from ${GITHUB_REPO}@${POLL_REF}; copy deploy/poll.sh to /opt/wtglg/poll.sh by hand."
fi

systemctl daemon-reload
systemctl enable --now wtglg-backup.timer
systemctl enable --now wtglg-poll.timer

echo "Bootstrap done. Next: create /opt/wtglg/.env (S3 keys included), then promote a release (Deploy workflow)."
