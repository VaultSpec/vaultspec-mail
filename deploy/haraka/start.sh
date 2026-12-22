#!/bin/sh
# Production Haraka: this folder's config over the image's, plus STARTTLS once Caddy has the certificate.
set -e
cp /deploy/config/* /haraka/config/
CERTS=/certs/caddy/certificates/acme-v02.api.letsencrypt.org-directory/mx1.vaultspecmail.com
if [ -f "$CERTS/mx1.vaultspecmail.com.crt" ]; then
  cp "$CERTS/mx1.vaultspecmail.com.crt" /haraka/config/tls_cert.pem
  cp "$CERTS/mx1.vaultspecmail.com.key" /haraka/config/tls_key.pem
  sed -i '1i tls' /haraka/config/plugins
  echo "STARTTLS on"
else
  rm -f /haraka/config/tls.ini
  echo "No certificate yet: STARTTLS off until the next restart"
fi
exec haraka -c /haraka
