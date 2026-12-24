#!/bin/bash
# Runs on the server (EC2 user data, and again by hand to update): installs Docker, fetches the code and the secrets,
# and starts everything. Secrets live only in SSM Parameter Store and /opt/vaultspec-mail/.env (root, 0600).
set -euo pipefail
export AWS_REGION=ap-south-1
if ! command -v docker >/dev/null; then
  dnf install -y docker git
  mkdir -p /usr/local/lib/docker/cli-plugins
  curl -fsSL "https://github.com/docker/compose/releases/download/v2.39.4/docker-compose-linux-aarch64" -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
  curl -fsSL "https://github.com/docker/buildx/releases/download/v0.29.1/buildx-v0.29.1.linux-arm64" -o /usr/local/lib/docker/cli-plugins/docker-buildx
  chmod +x /usr/local/lib/docker/cli-plugins/docker-buildx
  systemctl enable --now docker
fi
cd /opt
[ -d vaultspec-mail ] || git clone https://github.com/VaultSpec/vaultspec-mail.git
cd vaultspec-mail && git pull --ff-only

param() { aws ssm get-parameter --with-decryption --name "/vaultspec-mail/$1" --query Parameter.Value --output text; }
umask 077
{
  echo "POSTGRES_PASSWORD=$(param POSTGRES_PASSWORD)"
  echo "INTERNAL_TOKEN=$(param INTERNAL_TOKEN)"
  echo "S3_BUCKET=$(param S3_BUCKET)"
  printf 'DKIM_PRIVATE_KEY="%s"\n' "$(param DKIM_PRIVATE_KEY)"
  # Optional: the Mail address that gets postmaster@, abuse@, dmarc@ and tls-reports@ (unset: they're refused)
  echo "ROLE_MAILBOX=$(param ROLE_MAILBOX 2>/dev/null || true)"
  # Optional: VaultSpec Cloud's token for its notices (account invites); the same value is set on Cloud
  echo "SYSTEM_MAIL_TOKEN=$(param SYSTEM_MAIL_TOKEN 2>/dev/null || true)"
} > /opt/vaultspec-mail/.env

cd deploy
docker compose --env-file /opt/vaultspec-mail/.env up -d --build
# Haraka picks up Caddy's certificate when it starts: restart it once Caddy has one, and weekly for renewals
( sleep 120; docker compose --env-file /opt/vaultspec-mail/.env restart haraka ) &
cat > /etc/systemd/system/vaultspec-haraka-restart.service <<'UNIT'
[Unit]
Description=Restart Haraka so it loads Caddy's renewed certificate
[Service]
Type=oneshot
WorkingDirectory=/opt/vaultspec-mail/deploy
ExecStart=/usr/bin/docker compose --env-file /opt/vaultspec-mail/.env restart haraka
UNIT
cat > /etc/systemd/system/vaultspec-haraka-restart.timer <<'UNIT'
[Unit]
Description=Weekly Haraka restart for certificate renewals
[Timer]
OnCalendar=Mon 04:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload && systemctl enable --now vaultspec-haraka-restart.timer
