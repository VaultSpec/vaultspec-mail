// Finds the links in a decrypted message, so the reader can draw them. Only their text and address are kept: none of the
// sender's own markup reaches the page.
import type { Span } from '../sorter'

const BLOCKS = new Set(['P', 'DIV', 'TR', 'LI', 'UL', 'OL', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'BLOCKQUOTE', 'PRE', 'HR', 'CENTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const SKIP = new Set(['STYLE', 'SCRIPT', 'HEAD', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'OBJECT', 'IFRAME'])
/** Spacing that senders pad previews with: a paragraph of nothing else is empty. */
const BLANK = /^[\s\u00a0\u00ad\u034f\u200b-\u200f\u2060\ufeff]*$/

/** A web or email address that is safe to open, or undefined: never javascript:, data:, or a path on Mail's own site. */
export function safeHref(raw: string | null | undefined): string | undefined {
  try {
    const u = new URL((raw ?? '').trim())
    return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:' ? u.href : undefined
  } catch { return undefined }
}

const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>"]+|[\w.+-]+@[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}/gi

/** Plain text with its web and email addresses made into links. */
export function linkify(text: string): Span[] {
  const out: Span[] = []
  let at = 0
  for (const hit of text.matchAll(ADDRESS)) {
    // Punctuation that ends the sentence isn't part of the address; a closing bracket is only if it was opened in it
    let s = hit[0]
    for (;;) {
      const last = s.at(-1)!
      if (/[.,;:!?'’”*\]]/.test(last) || (last === ')' && s.split(')').length > s.split('(').length)) s = s.slice(0, -1)
      else break
    }
    const href = safeHref(/^https?:/i.test(s) ? s : /^www\./i.test(s) ? `https://${s}` : `mailto:${s}`)
    if (!href) continue
    if (hit.index > at) out.push({ text: text.slice(at, hit.index) })
    out.push({ text: s, href })
    at = hit.index + s.length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}

const filled = (el: HTMLElement) => {
  const c = (el.style.backgroundColor || el.getAttribute('bgcolor') || '').replace(/\s/g, '').toLowerCase()
  return !!c && !/^(#fff|#ffffff|white|transparent|inherit|initial|unset|none|rgb\(255,255,255\)|rgba\(.*,0\))$/.test(c)
}

/** Senders draw buttons as a link on a filled background, set on the link or on a box holding nothing else. */
function isButton(a: HTMLElement): boolean {
  const label = a.textContent?.trim() ?? ''
  if (!label || label.length > 60) return false
  if (/(^|[\s_-])(btn|button)($|[\s_-])/i.test(a.className)) return true
  if ([a, ...a.querySelectorAll<HTMLElement>('*')].some(filled)) return true
  let box = a.parentElement
  for (let i = 0; box && box.tagName !== 'BODY' && i < 4 && box.textContent?.trim() === label; i++, box = box.parentElement) if (filled(box)) return true
  return false
}

const hidden = (el: HTMLElement) => el.hidden || el.style.display === 'none' || el.style.visibility === 'hidden' || /^0(px)?$/.test(el.style.maxHeight)

/** An HTML message as paragraphs of text and links. DOMParser documents don't run or load anything. */
export function richHtml(html: string): Span[][] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const out: Span[][] = []
  let para: Span[] = []

  const flush = () => {
    // Tidy the spaces and line breaks where pieces meet, and at both ends
    const spans: Span[] = []
    let before = '\n'
    for (const s of para) {
      let text = s.text.replace(/ *\n */g, '\n')
      if (/\s$/.test(before)) text = text.replace(before.endsWith('\n') ? /^\s+/ : /^ +/, '')
      if (!text) continue
      spans.push({ ...s, text })
      before = text
    }
    while (spans.length) {
      const last = spans[spans.length - 1]
      last.text = last.text.trimEnd()
      if (last.text) break
      spans.pop()
    }
    if (!spans.every((s) => BLANK.test(s.text))) out.push(spans)
    para = []
  }

  const add = (text: string, link?: Span) => {
    const last = para[para.length - 1]
    // One link split over several tags stays one link
    if (last && last.href === link?.href && last.button === link?.button) last.text += text
    else para.push(link ? { ...link, text } : { text })
  }

  const walk = (node: Node, link?: Span) => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').replace(/[\s\u00a0]+/g, ' ')
      if (!text) return
      if (link) add(text, link)
      else for (const s of linkify(text)) add(s.text, s.href ? { text: '', href: s.href } : undefined)
      return
    }
    if (node.nodeType !== 1) return
    const el = node as HTMLElement
    const tag = el.tagName.toUpperCase()
    if (SKIP.has(tag) || hidden(el)) return
    if (tag === 'BR') {
      if (/\n\s*$/.test(para[para.length - 1]?.text ?? '')) flush()
      else add('\n')
      return
    }
    if (tag === 'IMG') {
      // Pictures aren't shown, so a linked one is named by its description
      const alt = el.getAttribute('alt')?.trim()
      if (link && alt) add(alt, link)
      return
    }
    let inner = link
    if (tag === 'A') {
      const href = safeHref(el.getAttribute('href'))
      if (href) inner = isButton(el) ? { text: '', href, button: true } : { text: '', href }
    }
    const block = BLOCKS.has(tag)
    if (block) flush()
    el.childNodes.forEach((c) => walk(c, inner))
    if (block) flush()
    else if (tag === 'TD' || tag === 'TH') add(' ')
  }
  if (doc.body) walk(doc.body)
  flush()
  return out
}
