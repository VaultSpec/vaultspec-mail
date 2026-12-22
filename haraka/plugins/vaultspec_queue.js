// Hands each accepted message to the Mail API, which encrypts it to every recipient's key and stores it.
// Haraka keeps no copy: if the API can't take it, the sender is told to try later (4xx) and retries.
'use strict'

// Haraka's address objects expose `address` as a property in 3.x (a method in older releases)
const addr = (a) => String(typeof a.address === 'function' ? a.address() : a.address).toLowerCase()

exports.hook_queue = function (next, connection) {
  const txn = connection.transaction
  const rspamd = txn.results.get('rspamd') || {}
  txn.message_stream.get_data((raw) => {
    const body = {
      mailFrom: txn.mail_from ? addr(txn.mail_from) : '',
      recipients: txn.rcpt_to.map(addr),
      remoteIp: connection.remote.ip,
      // Symbol names carry the SPF, DKIM and DMARC results; the API reads them before encrypting
      spam: { score: typeof rspamd.score === 'number' ? rspamd.score : null, action: rspamd.action || null, symbols: Object.keys(rspamd.symbols || {}) },
      raw: raw.toString('base64'),
    }
    fetch(`${process.env.MAIL_API_URL}/internal/deliver`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.INTERNAL_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((r) => {
        if (r.ok) return next(OK, 'Delivered')
        connection.logwarn(this, `deliver returned ${r.status}`)
        next(DENYSOFT, 'Temporary problem, try again later')
      })
      .catch((err) => {
        connection.logerror(this, `deliver failed: ${err.message}`)
        next(DENYSOFT, 'Temporary problem, try again later')
      })
  })
}
