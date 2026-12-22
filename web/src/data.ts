// Sample mail for the prototype. Every name, address and amount here is made up.
import type { Message, Rule } from './sorter'

export const ME = { name: 'Asha Verma', email: 'asha@vaultspecmail.com' }
export const MY_ADDRESSES = ['asha@vaultspecmail.com', 'asha@vaultspec.me']
export const CONTACTS = ['ananya@vaultspecmail.com', 'karthik.menon@gmail.com', 'priya.shah@outlook.com', 'papa@vaultspec.me', 'meera.nair@gmail.com', 'rohan@vaultspecmail.com']

/** Signed in: the account's own name and addresses replace the sample person (contacts come later). */
export function setIdentity(name: string, addresses: string[]) {
  ME.name = name
  ME.email = addresses[0] ?? ''
  MY_ADDRESSES.splice(0, MY_ADDRESSES.length, ...addresses)
  CONTACTS.splice(0, CONTACTS.length)
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const H = 60, D = 24 * 60

let n = 0
const msg = (m: Omit<Message, 'id' | 'unread' | 'starred' | 'folder' | 'to' | 'e2e'> & Partial<Message>): Message => ({
  id: `m${++n}`, unread: false, starred: false, folder: 'inbox', to: [ME], e2e: false, ...m,
})

export const DEFAULT_RULES: Rule[] = [
  { id: 'r-linear', kind: 'domain', value: 'linear.app', sectionId: 'work', source: 'default', enabled: true },
  { id: 'r-figma', kind: 'domain', value: 'figma.com', sectionId: 'work', source: 'default', enabled: true },
  { id: 'r-acme', kind: 'domain', value: 'acme.in', sectionId: 'work', source: 'default', enabled: true },
  { id: 'r-github', kind: 'domain', value: 'github.com', sectionId: 'updates', source: 'default', enabled: true },
]

export function sampleMail(): Message[] {
  n = 0
  return [
    msg({ from: { name: 'Ananya Rao', email: 'ananya@vaultspecmail.com' }, subject: 'Dinner on Saturday?', date: ago(38), unread: true, e2e: true,
      body: ['Booked the place near Jubilee Hills for 8. Can you bring the board game from last time?', 'Meera is coming with her cousin, so we’re six. Let me know if that works.'] }),
    msg({ from: { name: 'Razorpay', email: 'no-reply@razorpay.com' }, subject: 'Payment received: ₹299.00', date: ago(55), unread: true,
      body: ['Thanks for your payment. Keep this email for your records.'],
      receipt: [['Merchant', 'VaultSpec'], ['Plan', 'Pass Business, monthly'], ['Method', 'UPI'], ['Payment ID', 'pay_Q8xR2mLk7Tz'], ['Total', '₹299.00']] }),
    msg({ from: { name: 'Ravi Iyer', email: 'ravi@acme.in' }, subject: 'Q1 roadmap review: slides attached', date: ago(1 * H + 20), unread: true,
      body: ['Hi Asha, slides for Thursday’s review are attached. Page 14 has the hiring plan, I’d like your view on it before we share it wider.', 'Thanks, Ravi'],
      attachments: [{ name: 'Q1-roadmap.pdf', size: '2.4 MB' }] }),
    msg({ from: { name: 'Karthik Menon', email: 'karthik.menon@gmail.com' }, subject: 'Flat lease renewal', date: ago(2 * H + 10), unread: true,
      body: ['The owner sent the new agreement, I’ve signed my part. Rent goes up by 5% from March.', 'Can you sign by Friday? The scan is attached.'],
      attachments: [{ name: 'lease-2027.pdf', size: '640 KB' }] }),
    msg({ from: { name: 'Amazon.in', email: 'shipment-tracking@amazon.in' }, subject: 'Your order has shipped', date: ago(3 * H),
      body: ['Arriving Thursday by 9 pm.', 'Logitech MX Keys S, 1 item. Track your package in the Amazon app.'] }),
    msg({ from: { name: 'Linear', email: 'notifications@linear.app' }, subject: '3 issues assigned to you in Mail', date: ago(4 * H), unread: true,
      body: ['MAIL-112 Encrypt drafts before upload', 'MAIL-118 Move to section menu: keyboard support', 'MAIL-121 Show why a message is in a section'] }),
    msg({ from: { name: 'GitHub', email: 'notifications@github.com' }, subject: '[VaultSpec/mail-web] CI passed on main', date: ago(5 * H),
      body: ['All checks have passed: unit tests, typecheck, build.'] }),
    msg({ from: { name: 'Stratechery', email: 'ben@stratechery.com' }, subject: 'The end of the inbox as we know it', date: ago(7 * H), listUnsubscribe: true,
      body: ['Email is the one open messaging network everybody still has. This week: why that matters more as everything else closes up.'] }),
    msg({ from: { name: 'LinkedIn', email: 'messages-noreply@linkedin.com' }, subject: 'Rohan Gupta commented on your post', date: ago(9 * H),
      body: ['“Congrats on the launch! Post-quantum by default is the right call.”'] }),
    msg({ from: { name: 'Priya Shah', email: 'priya.shah@outlook.com' }, subject: 'Photos from Vizag', date: ago(D + 2 * H),
      body: ['Finally uploaded them, there are a lot of the beach and far too many of the food.', 'Link is in the album I shared with you.'] }),
    msg({ from: { name: 'Swiggy', email: 'noreply@swiggy.in' }, subject: 'Your order from Paradise Biryani', date: ago(D + 5 * H),
      body: ['Delivered at 9:12 pm.'], receipt: [['Chicken biryani', '₹389'], ['Delivery', '₹42'], ['Taxes', '₹55'], ['Total', '₹486']] }),
    msg({ from: { name: 'Google', email: 'no-reply@accounts.google.com' }, subject: 'Security alert: new sign-in on Mac', date: ago(D + 8 * H),
      body: ['Your Google Account was just signed in to from a new Mac. If this was you, you don’t need to do anything.'] }),
    msg({ from: { name: 'Figma', email: 'comments@figma.com' }, subject: 'Meera left 4 comments on “Mail, inbox v3”', date: ago(D + 9 * H),
      body: ['“Can the section dot be a touch bigger in the list?” and 3 more comments.'] }),
    msg({ from: { name: 'Papa', email: 'papa@vaultspec.me' }, subject: 'Insurance papers', date: ago(2 * D), e2e: true, starred: true,
      body: ['Scanned copies attached. Keep them safe, the originals are in the cupboard.'], attachments: [{ name: 'policy-2027.pdf', size: '1.1 MB' }, { name: 'nominee-form.jpg', size: '820 KB' }] }),
    msg({ from: { name: 'IndiGo', email: 'reservations@goindigo.in' }, subject: 'Booking confirmed: HYD → GOI', date: ago(2 * D + 3 * H),
      body: ['Have a pleasant journey.'], receipt: [['Flight', '6E 573'], ['Date', '14 Mar 2027, 06:10'], ['PNR', 'K7Q2LM'], ['Passengers', '2'], ['Total', '₹11,840']] }),
    msg({ from: { name: 'The Ken', email: 'newsletter@the-ken.com' }, subject: 'Why India’s UPI is going abroad', date: ago(2 * D + 6 * H), listUnsubscribe: true,
      body: ['A long read on the payment rails that quietly took over, and where they go next.'] }),
    msg({ from: { name: 'Meera Nair', email: 'meera.nair@gmail.com' }, subject: 'Re: Goa in March', date: ago(3 * D),
      body: ['Flights are cheaper on the 14th. Should we book before the sale ends on Sunday?'] }),
    msg({ from: { name: 'HDFC Bank', email: 'alerts@hdfcbank.net' }, subject: 'Your December statement is ready', date: ago(3 * D + 4 * H),
      body: ['Your credit card statement for December is ready. Total due: ₹18,204 by 12 Jan.'] }),
    msg({ from: { name: 'Product Hunt', email: 'hello@digest.producthunt.com' }, subject: 'Top products this week', date: ago(4 * D), listUnsubscribe: true,
      body: ['Five launches worth your time this week.'] }),
    msg({ from: { name: 'Rohan Gupta', email: 'rohan@vaultspecmail.com' }, subject: 'Book recommendations', date: ago(6 * D), e2e: true,
      body: ['You’ll like the one about the Indus script. I’ll bring it on Saturday.'] }),
    // Elsewhere
    msg({ folder: 'spam', from: { name: 'Lucky Draw Team', email: 'winner@prize-claims.top' }, subject: 'You have won ₹25,00,000 — claim now', date: ago(5 * H),
      body: ['Send your bank details to claim your prize today.'] }),
    msg({ folder: 'spam', from: { name: 'Crypto Desk', email: 'desk@fast-returns.biz' }, subject: '10x returns in 7 days guaranteed', date: ago(D + 1 * H), body: ['Limited seats.'] }),
    msg({ folder: 'sent', from: ME, to: [{ name: 'Ravi Iyer', email: 'ravi@acme.in' }], subject: 'Re: Hiring plan', date: ago(D + 3 * H), body: ['Looks good, one question on the Q2 numbers. Will call tomorrow.'] }),
    msg({ folder: 'sent', from: ME, to: [{ name: 'Ananya Rao', email: 'ananya@vaultspecmail.com' }], subject: 'Re: Birthday plan', date: ago(4 * D), e2e: true, body: ['Sorted, the cake is ordered.'] }),
    msg({ folder: 'drafts', from: ME, to: [{ name: 'Karthik Menon', email: 'karthik.menon@gmail.com' }], subject: 'Re: Flat lease renewal', date: ago(30), body: ['Will sign tonight. Can we ask about the'] }),
    msg({ folder: 'archive', from: { name: 'Zomato', email: 'noreply@zomato.com' }, subject: 'Your order from Chutneys', date: ago(9 * D), body: ['Delivered.'] }),
  ]
}
