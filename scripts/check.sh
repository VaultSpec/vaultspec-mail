#!/usr/bin/env bash
# Everything, locally: the stack, the API's tests, real SMTP in and out, and the web app.
# Needs Docker and the local Cloud with version 2 accounts on (127.0.0.1:8095).
set -euo pipefail
cd "$(dirname "$0")/.."

curl -fsS -o /dev/null -m 5 http://127.0.0.1:8095/v2/signup/challenge || { echo "Local Cloud isn't running on :8095"; exit 1; }

echo "── stack";       docker compose up -d --build --wait >/dev/null && ./scripts/smoke.sh
echo "── api";         (cd server && npm run -s typecheck && npx vitest run --reporter=dot)
echo "── end to end";  (cd server && npx vitest run --config vitest.e2e.config.ts --reporter=dot)
echo "── web";         (cd web && npx tsc -b && npx vitest run --reporter=dot)
echo "All good."
