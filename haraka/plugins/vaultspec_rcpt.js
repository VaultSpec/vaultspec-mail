// Accepts mail only for addresses that have Mail set up (a key in the Mail key directory), and bounces it when the
// account's storage has stayed full past the grace period.
// The answer comes from the Mail API; nothing is decided here.
'use strict'

let DSN = null
try { DSN = require('haraka-dsn') } catch { /* older Haraka: plain reply */ }

// Haraka's address objects expose `address` as a property in 3.x (a method in older releases)
const addr = (a) => String(typeof a.address === 'function' ? a.address() : a.address).toLowerCase()

exports.hook_rcpt = function (next, connection, params) {
  // Outgoing mail from the Mail API (allowed to relay by IP): any recipient, delivered by Haraka's outbound queue
  if (connection.relaying) return next()
  const address = addr(params[0])
  const url = `${process.env.MAIL_API_URL}/internal/recipient?address=${encodeURIComponent(address)}`
  fetch(url, { headers: { authorization: `Bearer ${process.env.INTERNAL_TOKEN}` } })
    .then((r) => {
      if (r.status === 200) return next(OK)
      if (r.status === 404) return next(DENY, 'No such mailbox here')
      // Storage full past the grace period: a permanent "mailbox full", so the sender is told
      if (r.status === 507) return next(DENY, DSN ? DSN.mbox_full('Mailbox full', 552) : 'Mailbox full')
      connection.logwarn(this, `recipient check returned ${r.status}`)
      next(DENYSOFT, 'Temporary problem, try again later')
    })
    .catch((err) => {
      connection.logerror(this, `recipient check failed: ${err.message}`)
      next(DENYSOFT, 'Temporary problem, try again later')
    })
}
