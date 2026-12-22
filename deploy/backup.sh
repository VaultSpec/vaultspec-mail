#!/bin/sh
# Every night: dump the database (it holds only encrypted summaries and public keys) and copy it to S3.
# The bucket keeps backups/ for 30 days.
set -e
apk add --no-cache postgresql16-client aws-cli >/dev/null
while true; do
  f="mail-$(date -u +%Y%m%d-%H%M).sql.gz"
  if pg_dump -h postgres -U mail mail | gzip > "/tmp/$f" && aws s3 cp --only-show-errors "/tmp/$f" "s3://$S3_BUCKET/backups/$f"; then
    echo "backed up $f"
  else
    echo "backup failed"
  fi
  rm -f "/tmp/$f"
  sleep 86400
done
