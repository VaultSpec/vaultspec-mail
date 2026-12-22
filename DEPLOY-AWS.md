# Deploying VaultSpec Mail on AWS

Not deployed yet. This is the plan for when the local stack (`make check`) is complete and tested. Mail runs on our
own servers in the VaultSpec AWS account (AWS CLI profile `vaultspec`, region ap-south-1, Mumbai). No SES: we
receive and send mail ourselves. Check the account before every command: `AWS_PROFILE=vaultspec aws sts get-caller-identity`.

## Live setup: one server (started December 2026)

Everything runs on one EC2 server, `vaultspec-mail` (t4g.small, Amazon Linux 2023), from `deploy/`:
- Elastic IP 15.252.57.108 = `mx1.vaultspecmail.com` (MX) and `mail.vaultspec.me` (web app, Caddy with Let's Encrypt).
- Containers: Haraka (25 public; 587 relay for the API, private), rspamd + Redis, Mail API, Postgres (EBS volume),
  Caddy with the web app, nightly `pg_dump` to S3.
- S3 bucket `vaultspec-mail-bodies-aps1` (private, encrypted; `backups/` kept 30 days).
- Secrets in SSM Parameter Store under `/vaultspec-mail/` (Postgres password, internal token, DKIM private key);
  the DKIM public key is `deploy/dkim-vs1.pub`.
- Role `vaultspec-mail-server`: that bucket, those parameters, and Session Manager. Security group `vaultspec-mail-mx`:
  25, 80 and 443 only; no SSH. Shell access: `aws ssm start-session --target <instance-id>`.
- Update: on the server, `sudo /opt/vaultspec-mail/deploy/bootstrap.sh` (pulls main, rebuilds, restarts).

The table below is the larger setup to move to when traffic needs it.

## What runs where

| Piece | Local | AWS |
|---|---|---|
| SMTP in (MX) | Haraka in Docker, port 2525 | EC2 `mx1` (t4g.small), Haraka on 25, Elastic IP with reverse DNS |
| Spam check | rspamd + Redis in Docker | Same box as Haraka (Docker), not reachable from outside |
| SMTP out | the API signs with DKIM and hands to Mailpit | the API signs and hands to Haraka on `mx1` (relay port, private network only), which queues, retries and delivers by MX |
| Mail API | Docker, port 8097 | EC2 `mail-api` (t4g.small) behind an ALB with TLS at `mail-api.vaultspec.me` |
| Database | Postgres 16 in Docker | RDS Postgres 16 (db.t4g.micro to start), private subnet, encrypted, daily snapshots |
| Message bodies | SeaweedFS (S3 API) | S3 bucket `vaultspec-mail-bodies` (private, SSE-S3, versioning off, Block Public Access on) |
| Secrets | in docker-compose (local values) | SSM Parameter Store (SecureString): `INTERNAL_TOKEN`, `DKIM_PRIVATE_KEY`, `DATABASE_URL` |
| Web app | Vite on 5190 | static build on S3 + CloudFront at `mail.vaultspec.me`, `/cloud` and `/mail-api` routed to their APIs |

Everything else (Cloud, Pass) stays on Railway for now and moves to AWS later. The Mail API calls Cloud at its
public URL (`CLOUD_API_URL`).

## Order of work

1. **Send the port-25 request first** (it takes days). EC2 blocks outbound port 25 until AWS approves the request,
   and the same form sets reverse DNS for the Elastic IP. Allocate the Elastic IP first (it's billed hourly while
   unattached, so attach it to `mx1` soon). Draft for the form ("Request to remove email sending limitations"):
   > We run our own mail service, VaultSpec Mail, for our users at vaultspecmail.com and vaultspec.me. This Elastic
   > IP is our MX and outbound mail server (Haraka). Mail is sent only by signed-in users of our service, with
   > per-account daily limits, SPF, DKIM and DMARC on both domains, and bounce and complaint handling. We don't send
   > bulk or marketing mail. Reverse DNS: `<elastic-ip>` → `mx1.vaultspecmail.com`.
2. **Network:** a VPC with public subnets (ALB, `mx1`) and private subnets (RDS, `mail-api`). Security groups:
   `mx1` takes 25 from anywhere and the relay port only from `mail-api`; `mail-api` takes 8097 only from the ALB and
   from `mx1`; RDS takes 5432 only from `mail-api`. SSH only through SSM Session Manager (no port 22).
3. **Data:** the S3 bucket and RDS. The API runs its migrations at start.
4. **Boxes:** both EC2 instances run Docker Compose with images from ECR, built in GitHub Actions. An IAM instance
   role gives `mail-api` access to the one bucket and its SSM parameters, nothing else.
5. **TLS:** STARTTLS on Haraka with a Let's Encrypt certificate for `mx1.vaultspecmail.com` (renewed by certbot on
   the box); the ALB uses ACM.
6. **DNS** (see below), on a test address first.
7. **Warm-up:** once port 25 is open, send small volumes first (our own test accounts, then early users), watch
   Google Postmaster Tools and Microsoft SNDS, and keep the daily send limit low (`SENDS_PER_DAY`) for the first weeks.

## DNS records, for each of vaultspecmail.com and vaultspec.me

**vaultspec.me already has mail at Proton (MX). Moving its MX breaks that mailbox: confirm before changing it.**
vaultspecmail.com can go first.

| Record | Value |
|---|---|
| `MX` | `10 mx1.vaultspecmail.com.` |
| `A mx1.vaultspecmail.com` | the Elastic IP (and the matching reverse DNS from step 1) |
| `TXT` (SPF) | `v=spf1 ip4:<elastic-ip> -all` |
| `TXT vs1._domainkey` | `v=DKIM1; k=rsa; p=<public key>` (one key pair for both domains; selector `vs1` = `DKIM_SELECTOR`) |
| `TXT _dmarc` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@vaultspec.me` (start at `p=none` for two weeks, then quarantine) |
| `TXT _mta-sts` + `mta-sts.` host | MTA-STS policy, `mode: testing` first |
| `TXT _smtp._tls` | `v=TLSRPTv1; rua=mailto:tls-reports@vaultspec.me` |

Make the DKIM key with `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048`, store the private half in SSM
only, and publish the public half. Never commit either half.

## Local-only settings to undo on AWS

Test mail reaches the local stack from Docker's private network, so a few settings make it be checked like outside
mail. On AWS outside mail comes from public IPs; remove these so mail between our own servers isn't scored:
- `rspamd/local.d/spf.conf`, `dkim.conf`, `dmarc.conf` (`check_local = true`): delete them.
- `haraka/config/rspamd.ini`: set `[check] private_ip` and `local_ip` back to `false`.

## Before real users (not done locally yet)

- Bounces for outside mail come from Haraka's outbound queue on `mx1` (locally Mailpit accepts everything, so only
  the arriving side is tested: reports are recognised and shown as "Not delivered").
- Abuse: per-account limits on recipients and sends, and blocking an account that sends spam.
- Cloud tells Mail when an address is turned off or an account is deleted (a webhook), so the MX stops accepting it
  and its mail is deleted.
- Backups: RDS snapshots plus S3; restore tested once.
- Monitoring: CloudWatch alarms on queue size, API errors, disk, and the relay's deferral rate.
- Cost to start: two t4g.small, one db.t4g.micro, one ALB, one Elastic IP, S3 by usage. Roughly US$60–80 a month
  before traffic.
