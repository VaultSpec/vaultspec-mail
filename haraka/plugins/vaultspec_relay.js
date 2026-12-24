// Outgoing mail through our relay server.
//
// The mail server's own host blocks port 25 going out, so when RELAY_HOST is set, every message Haraka delivers
// to another provider goes to that relay instead (submission port, STARTTLS), and the relay hands it to the
// recipient's server. Incoming mail doesn't pass through here. Without RELAY_HOST, Haraka delivers directly.
// The relay accepts only this server's address and only over TLS; DKIM signing stays with the Mail API.

exports.register = function () {
  this.relay = (process.env.RELAY_HOST || '').trim()
  this.port = Number(process.env.RELAY_PORT || 587)
  if (!this.relay) {
    this.loginfo('no RELAY_HOST: delivering directly')
    return
  }
  this.loginfo(`delivering outgoing mail through ${this.relay}:${this.port}`)
  this.register_hook('get_mx', 'via_relay')
}

exports.via_relay = function (next, hmail, domain) {
  next(OK, { exchange: this.relay, port: this.port, priority: 0 })
}
