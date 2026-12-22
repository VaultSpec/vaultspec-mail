import { useEffect, useState } from 'react'
import App from '../App'
import { setIdentity } from '../data'
import { Live } from './session'
import { SignIn } from './SignIn'

type Mode = { kind: 'loading' } | { kind: 'signin' } | { kind: 'sample' } | { kind: 'live'; live: Live }

const SAMPLE = 'vaultspec-mail-sample'

function enter(live: Live): Mode {
  setIdentity(live.account.username ?? live.addresses[0] ?? '', live.addresses)
  return { kind: 'live', live }
}

export function Root() {
  const [mode, setMode] = useState<Mode>({ kind: 'loading' })

  useEffect(() => {
    Live.resume().then((live) => setMode(live ? enter(live) : sessionStorage.getItem(SAMPLE) ? { kind: 'sample' } : { kind: 'signin' }))
  }, [])

  if (mode.kind === 'loading') return <main className="auth"><p className="muted">Opening…</p></main>
  if (mode.kind === 'signin') return (
    <SignIn
      onSignedIn={async (signedIn) => setMode(enter(await Live.start(signedIn)))}
      onSample={() => { sessionStorage.setItem(SAMPLE, '1'); setMode({ kind: 'sample' }) }}
    />
  )
  if (mode.kind === 'sample') return <App onSignOut={() => { sessionStorage.removeItem(SAMPLE); location.reload() }} />
  return <App key={mode.live.account.id} live={mode.live} onSignOut={async () => { await mode.live.signOut(); location.reload() }} />
}
