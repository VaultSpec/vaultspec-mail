#!/usr/bin/env bash
# L0: every service answers.
set -euo pipefail
fail() { echo "FAIL: $1"; exit 1; }
curl -fsS http://127.0.0.1:8097/health | grep -q '"ok":true' || fail "Mail API health"
echo "ok   Mail API healthy (Postgres and S3 reachable)"
banner=$(python3 - <<'P'
import smtplib
s = smtplib.SMTP("127.0.0.1", 2525, timeout=10)
code, msg = s.ehlo("smoke.test")
s.quit()
print(code)
P
)
[ "$banner" = "250" ] || fail "SMTP EHLO ($banner)"
echo "ok   SMTP answers EHLO on 2525"
curl -fsS http://127.0.0.1:11334/stat >/dev/null || fail "rspamd controller"
echo "ok   rspamd up"
curl -fsS http://127.0.0.1:8025/api/v1/info >/dev/null || fail "Mailpit"
echo "ok   Mailpit up"
echo "L0 smoke test passed"
