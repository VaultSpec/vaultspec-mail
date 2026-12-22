import { generateKeyPairSync } from 'node:crypto'
import nodemailer from 'nodemailer'
import type { Config } from './config.ts'

export interface Outbound {
  send(input: { from: string; recipients: string[]; raw: Buffer }): Promise<void>
}

/** Hands outside mail to the relay, DKIM-signed for the sender's domain. */
export class SmtpOutbound implements Outbound {
  private transport: ReturnType<typeof nodemailer.createTransport>
  private key: string

  constructor(private config: Config, log: (msg: string) => void = console.warn) {
    this.transport = nodemailer.createTransport({ host: config.OUTBOUND_SMTP_HOST, port: config.OUTBOUND_SMTP_PORT, secure: false, ignoreTLS: true })
    if (config.DKIM_PRIVATE_KEY) this.key = config.DKIM_PRIVATE_KEY
    else {
      log('DKIM_PRIVATE_KEY is not set: signing with a throwaway key (local only)')
      this.key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    }
  }

  async send({ from, recipients, raw }: { from: string; recipients: string[]; raw: Buffer }) {
    await this.transport.sendMail({
      envelope: { from, to: recipients },
      raw,
      dkim: { domainName: from.slice(from.lastIndexOf('@') + 1), keySelector: this.config.DKIM_SELECTOR, privateKey: this.key },
    })
  }
}
