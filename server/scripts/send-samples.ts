// LOCAL ONLY: sends a handful of realistic messages through the local Haraka (127.0.0.1:2525) to an address.
import nodemailer from 'nodemailer'

const to = process.argv[2]
if (!to) throw new Error('usage: send-samples.ts <address>')
const smtp = nodemailer.createTransport({ host: '127.0.0.1', port: 2525, secure: false, ignoreTLS: true })

const samples = [
  { from: '"Ananya Rao" <ananya@friends.example>', subject: 'Dinner on Saturday?', text: 'Booked the place near Jubilee Hills for 8. Can you bring the board game from last time?\n\nMeera is coming with her cousin, so we are six.' },
  { from: '"Razorpay" <no-reply@razorpay.com>', subject: 'Payment received: ₹299.00', text: 'Thanks for your payment. Keep this email for your records.\n\nMerchant: VaultSpec\nTotal: ₹299.00' },
  { from: '"Linear" <notifications@linear.app>', subject: '3 issues assigned to you', text: 'MAIL-112 Encrypt drafts before upload\nMAIL-118 Move to section menu: keyboard support' },
  { from: '"The Weekly Byte" <newsletter@weeklybyte.example>', subject: 'This week in privacy', html: '<h1>This week</h1><p>Why <b>post-quantum</b> encryption matters for email.</p><p>Read more on our site.</p>', headers: { 'List-Unsubscribe': '<mailto:unsub@weeklybyte.example>' } },
  { from: '"Karthik Menon" <karthik@friends.example>', subject: 'Flat lease renewal', text: 'The owner sent the new agreement. Can you sign by Friday? The scan is attached.', attachments: [{ filename: 'lease-2027.txt', content: 'Lease agreement (sample)' }] },
  { from: 'offers@prize-claims.example', subject: 'You won', text: 'XJS*C4JDBQADN1.NSBN3*2IDNEN*GTUBE-STANDARD-ANTI-UBE-TEST-EMAIL*C.34X' },
  { from: '"VaultSpec Security" <security@vaultspecmail.com>', subject: 'Your account will be closed', text: 'Confirm your password at the link below to keep your account.' },
]
for (const s of samples) await smtp.sendMail({ to, ...s })

// A delivery failure report, as a remote server would send for an address that doesn't exist
await smtp.sendMail({
  envelope: { from: '', to },
  raw: [
    'From: Mail Delivery System <MAILER-DAEMON@mx.example.net>', `To: ${to}`, 'Subject: Undelivered Mail Returned to Sender',
    'MIME-Version: 1.0', 'Content-Type: multipart/report; report-type=delivery-status; boundary="b1"', '',
    '--b1', 'Content-Type: text/plain', '', 'Your message to nobody@example.net could not be delivered: no such user.',
    '--b1', 'Content-Type: message/delivery-status', '', 'Reporting-MTA: dns; mx.example.net', '',
    'Final-Recipient: rfc822; nobody@example.net', 'Action: failed', 'Status: 5.1.1', '--b1--', '',
  ].join('\r\n'),
})
console.log(`Sent ${samples.length + 1} messages to ${to}`)
