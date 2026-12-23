import { describe, expect, it } from 'vitest'
import { addRule, classify, DEFAULT_SECTIONS, iconOf, type Rule } from './sorter'
import { CONTACTS, DEFAULT_RULES, sampleMail } from './data'

const place = (subject: string, rules: Rule[] = DEFAULT_RULES) => {
  const m = sampleMail().find((x) => x.subject.startsWith(subject))!
  return classify(m, rules, DEFAULT_SECTIONS, CONTACTS)
}

describe('built-in sorting', () => {
  it.each([
    ['Dinner on Saturday', 'primary'],
    ['Payment received', 'transactional'],
    ['Q1 roadmap', 'work'],
    ['Your order has shipped', 'transactional'],
    ['3 issues assigned', 'work'],
    ['[VaultSpec/mail-web]', 'updates'],
    ['The end of the inbox', 'newsletters'],
    ['Rohan Gupta commented', 'social'],
    ['Security alert', 'updates'],
    ['Booking confirmed', 'transactional'],
  ])('%s → %s', (subject, section) => expect(place(subject).sectionId).toBe(section))

  it('gives a reason', () => expect(place('Payment received').reason).toMatch(/payment service/))
})

describe('your corrections', () => {
  it('a sender rule beats the built-ins', () => {
    const rule: Rule = { id: 'x', kind: 'sender', value: 'no-reply@razorpay.com', sectionId: 'work', source: 'you', enabled: true }
    const p = place('Payment received', addRule(DEFAULT_RULES, rule))
    expect(p.sectionId).toBe('work')
    expect(p.reason).toMatch(/rule you made/)
  })

  it('a newer rule for the same sender replaces the older one', () => {
    const a: Rule = { id: 'a', kind: 'domain', value: 'acme.in', sectionId: 'primary', source: 'you', enabled: true }
    const rules = addRule(DEFAULT_RULES, a)
    expect(rules.filter((r) => r.value === 'acme.in')).toHaveLength(1)
    expect(place('Q1 roadmap', rules).sectionId).toBe('primary')
  })

  it('a hand-moved message stays put, and a disabled rule is skipped', () => {
    const m = { ...sampleMail()[0], sectionOverride: 'work' }
    expect(classify(m, DEFAULT_RULES, DEFAULT_SECTIONS, CONTACTS).sectionId).toBe('work')
    const off = DEFAULT_RULES.map((r) => ({ ...r, enabled: false }))
    expect(place('3 issues assigned', off).sectionId).toBe('updates')
  })

  it('falls back when a rule points at a deleted section', () => {
    const rule: Rule = { id: 'g', kind: 'domain', value: 'goindigo.in', sectionId: 'travel', source: 'you', enabled: true }
    expect(place('Booking confirmed', [rule]).sectionId).toBe('transactional')
  })
})

describe('section icons', () => {
  it('built-ins have their own, older or unknown ones fall back', () => {
    expect(DEFAULT_SECTIONS.map(iconOf)).toEqual(['user', 'briefcase', 'receipt', 'bell', 'newspaper', 'users'])
    expect(iconOf({ id: 'work' })).toBe('briefcase')
    expect(iconOf({ id: 's-1' })).toBe('tag')
    expect(iconOf({ id: 's-2', icon: 'rocket' })).toBe('tag')
    expect(iconOf({ id: 's-3', icon: 'plane' })).toBe('plane')
  })
})
