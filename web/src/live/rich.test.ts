import { describe, expect, it } from 'vitest'
import { linkify, safeHref } from './rich'

const links = (t: string) => linkify(t).filter((s) => s.href).map((s) => [s.text, s.href])

describe('links in a message', () => {
  it('finds web and email addresses', () => {
    expect(links('Portal: https://d-1.awsapps.com/start/ or www.example.com, or write to help@example.com.')).toEqual([
      ['https://d-1.awsapps.com/start/', 'https://d-1.awsapps.com/start/'],
      ['www.example.com', 'https://www.example.com/'],
      ['help@example.com', 'mailto:help@example.com'],
    ])
  })
  it('leaves out the punctuation around an address', () => {
    expect(links('(see https://example.com/a_(b)).')).toEqual([['https://example.com/a_(b)', 'https://example.com/a_(b)']])
  })
  it('keeps every character of the text', () => {
    const t = 'A https://example.com/x, then b@example.com! End'
    expect(linkify(t).map((s) => s.text).join('')).toBe(t)
  })
  it('opens only web and email addresses', () => {
    const bad = ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', '/account', '', null]
    expect(bad.map(safeHref)).toEqual(bad.map(() => undefined))
    expect(safeHref('https://example.com')).toBe('https://example.com/')
  })
})
