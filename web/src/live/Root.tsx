import { useEffect, useState } from 'react'
import App from '../App'
import type { SignedIn } from '../account'
import { setIdentity } from '../data'
import { Live } from './session'
import { SignIn } from './SignIn'
import { SignUp } from './SignUp'

type Mode = { kind: 'loading' } | { kind: 'signin' } | { kind: 'signup' } | { kind: 'sample' } | { kind: 'live'; live: Live }

const SAMPLE = 'vaultspec-mail-sample'

function enter(live: Live): Mode {
  setIdentity(live.account.username ?? live.addresses[0] ?? '', live.addresses)
  return { kind: 'live', live }
}

export function Root() {
  const [mode, setMode] = useState<Mode>({ kind: 'loading' })

  useEffect(() => {
    // “Create your address” from the product page wins over a sample mailbox left open in this tab
    if (location.hash === '#signup') sessionStorage.removeItem(SAMPLE)
    // #sample opens the sample mailbox, like “Try it with sample mail” on the sign-in page
    if (location.hash === '#sample') { sessionStorage.setItem(SAMPLE, '1'); history.replaceState(null, '', location.pathname) }
    Live.resume().then((live) => setMode(live ? enter(live) : sessionStorage.getItem(SAMPLE) ? { kind: 'sample' } : { kind: location.hash === '#signup' ? 'signup' : 'signin' }))
  }, [])

  if (mode.kind === 'loading') return <main className="auth"><p className="muted">Opening…</p></main>
  const open = async (signedIn: SignedIn) => { history.replaceState(null, '', location.pathname); setMode(enter(await Live.start(signedIn))) }
  if (mode.kind === 'signup') return <SignUp onDone={open} onSignIn={() => { history.replaceState(null, '', location.pathname); setMode({ kind: 'signin' }) }} />
  if (mode.kind === 'signin') return (
    <SignIn
      onSignedIn={open}
      onSignUp={() => { history.replaceState(null, '', '#signup'); setMode({ kind: 'signup' }) }}
      onSample={() => { sessionStorage.setItem(SAMPLE, '1'); setMode({ kind: 'sample' }) }}
    />
  )
  if (mode.kind === 'sample') return <App onSignOut={() => { sessionStorage.removeItem(SAMPLE); location.reload() }} />
  return <App key={mode.live.account.id} live={mode.live} onSignOut={async () => { await mode.live.signOut(); location.reload() }} />
}
