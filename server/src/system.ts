import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import type { Deps } from './app.ts'
import { internal } from './auth.ts'
import { HttpError } from './errors.ts'

/** VaultSpec's own notices (account invites, say) come from here. */
export const SYSTEM_FROM = { name: 'VaultSpec', address: 'no-reply@vaultspecmail.com' }
const VAULTSPEC = ['vaultspecmail.com', 'vaultspec.me']

// Builds the message only; sending is the outbound relay's job, which signs it with DKIM
const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' })

/**
 * VaultSpec Cloud sends notices to people's outside addresses through VaultSpec Mail: POST /internal/system-mail,
 * with SYSTEM_MAIL_TOKEN (a different token from Haraka's). One recipient per call, always from SYSTEM_FROM, out
 * through Haraka and the relay like any outside mail. Off when SYSTEM_MAIL_TOKEN isn't set.
 */
export function systemMailRoutes(app: FastifyInstance, deps: Deps) {
  const token = deps.config.SYSTEM_MAIL_TOKEN
  if (!token) return
  const only = internal(token)

  app.post('/internal/system-mail', { preHandler: only, bodyLimit: 512 * 1024 }, async (request) => {
    const body = z.object({
      to: z.string().max(254).transform((s) => s.trim().toLowerCase()).pipe(z.string().email()),
      subject: z.string().min(1).max(200).refine((s) => !/[\r\n]/.test(s)),
      text: z.string().min(1).max(50_000),
      html: z.string().max(200_000).optional(),
    }).strict().parse(request.body)
    // Our own addresses get encrypted mail, not plain notices sent out and back in
    if (VAULTSPEC.includes(body.to.slice(body.to.lastIndexOf('@') + 1))) throw new HttpError(400, 'internal_address', 'Not for VaultSpec addresses.')
    const built = await composer.sendMail({
      from: SYSTEM_FROM, to: body.to, subject: body.subject, text: body.text, html: body.html,
      messageId: `<${randomUUID()}@vaultspecmail.com>`,
      headers: { 'Auto-Submitted': 'auto-generated' },
    })
    try { await deps.outbound.send({ from: SYSTEM_FROM.address, recipients: [body.to], raw: built.message as Buffer }) }
    catch (e) { request.log.warn({ err: e }, 'relay refused a system email'); throw new HttpError(502, 'relay_failed', 'Couldn’t send right now. Try again.') }
    return { sent: true }
  })
}
