// Reads a decrypted message. Runs only on the device.
import PostalMime from 'postal-mime'
import type { Message } from '../sorter'
import { richHtml } from './rich'

const size = (n: number) => n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`

/** HTML to plain text without running or loading anything in it (DOMParser documents don't fetch or execute). */
function htmlText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('style, script, head').forEach((n) => n.remove())
  doc.querySelectorAll('br').forEach((n) => n.replaceWith('\n'))
  doc.querySelectorAll('p, div, tr, li, h1, h2, h3, h4, table').forEach((n) => n.append('\n\n'))
  return doc.body?.textContent ?? ''
}

export async function readMime(raw: Uint8Array): Promise<Partial<Message>> {
  const mail = await PostalMime.parse(raw)
  const text = mail.text?.trim() ? mail.text : mail.html ? htmlText(mail.html) : ''
  const body = text.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((p) => p.replace(/[ \t]+/g, ' ').trim()).filter(Boolean)
  // The plain version often drops the links, so read the HTML one when it has some
  const rich = mail.html ? richHtml(mail.html) : []
  const files = mail.attachments.filter((a) => a.disposition !== 'inline')
  return {
    body: body.length ? body : ['(This message has no text.)'],
    rich: rich.some((p) => p.some((s) => s.href)) ? rich : undefined,
    // Decrypted here; offered as a download from memory, never uploaded anywhere
    attachments: files.map((a) => ({
      name: a.filename || 'Attachment',
      size: size(typeof a.content === 'string' ? a.content.length : a.content.byteLength),
      url: URL.createObjectURL(new Blob([a.content as BlobPart], { type: a.mimeType || 'application/octet-stream' })),
    })),
    bodyLoaded: true,
  }
}
