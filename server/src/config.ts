import { z } from 'zod'

const env = z.object({
  PORT: z.coerce.number().default(8097),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  DATABASE_URL: z.string(),
  S3_ENDPOINT: z.string().optional(),          // MinIO locally; unset on AWS (S3 itself)
  S3_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string(),
  S3_ACCESS_KEY: z.string().optional(),        // unset on AWS: the server's instance role is used
  S3_SECRET_KEY: z.string().optional(),
  CLOUD_API_URL: z.string(),
  INTERNAL_TOKEN: z.string().min(16),          // Haraka → API; never leaves the private network
  // VaultSpec Cloud → API, for its notices to outside addresses (/internal/system-mail). Unset: no such route.
  SYSTEM_MAIL_TOKEN: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(32).optional()),
  // Mail to outside addresses: an SMTP relay (Mailpit locally; the outbound Haraka on AWS), signed with DKIM here
  OUTBOUND_SMTP_HOST: z.string().default('127.0.0.1'),
  OUTBOUND_SMTP_PORT: z.coerce.number().int().default(1025),
  DKIM_SELECTOR: z.string().default('vs1'),
  /** PEM, one key for both domains. Unset locally: a throwaway key is made at start. */
  DKIM_PRIVATE_KEY: z.string().optional(),
  SENDS_PER_DAY: z.coerce.number().int().default(500),
  MAX_MESSAGE_BYTES: z.coerce.number().default(25 * 1024 * 1024),
  // Where postmaster@, abuse@, dmarc@ and tls-reports@ (both domains) are delivered: a Mail address with a key.
  // Unset: they're refused like any address without a mailbox.
  // A welcome in each account's first inbox (welcome.ts); 'false' turns it off
  WELCOME_MESSAGE: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  ROLE_MAILBOX: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().max(254).transform((s) => s.trim().toLowerCase()).pipe(z.string().regex(/^[^@\s]+@[^@\s]+$/)).optional()),
  // Drive keeps the account's one storage number (Drive and Mail together); Mail reports its part. Unset: not reported.
  DRIVE_API_URL: z.string().optional(),
  DRIVE_INTERNAL_TOKEN: z.string().min(16).optional(),
})

export type Config = z.infer<typeof env>
export const loadConfig = (source: NodeJS.ProcessEnv = process.env): Config => env.parse(source)
