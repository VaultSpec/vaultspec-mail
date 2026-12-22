import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, State } from '../store'
import { stateOf, type Live } from './session'

const PULL_EVERY_MS = 15_000

/**
 * Keeps a signed-in mailbox in step with the server: pulls new mail and changes from other devices, and sends this
 * device's changes (read, starred, folder, moved to a section, sorting settings), each sealed before it leaves.
 */
export function useLive(live: Live | undefined, state: State, dispatch: React.Dispatch<Action>) {
  const [status, setStatus] = useState<'syncing' | 'ok' | 'offline'>('syncing')
  const ready = useRef(false)

  const pull = useCallback(async () => {
    if (!live) return
    try {
      const { upserts, deletes } = await live.pull()
      if (upserts.length || deletes.length) dispatch({ type: 'synced', upserts, deletes })
      setStatus('ok')
    } catch (e) {
      console.warn('Sync failed', e)
      setStatus('offline')
    }
  }, [live, dispatch])

  // First load: settings, then mail; then keep pulling while the tab is open and when it comes back into view
  useEffect(() => {
    if (!live) return
    let stop = false
    ;(async () => {
      try {
        const s = await live.loadSettings()
        if (s && !stop) dispatch({ type: 'settings', sections: s.sections, rules: s.rules })
      } catch (e) { console.warn('Settings failed to load', e) }
      ready.current = true
      if (!stop) await pull()
    })()
    const timer = setInterval(() => { if (document.visibilityState === 'visible') pull() }, PULL_EVERY_MS)
    const onShow = () => { if (document.visibilityState === 'visible') pull() }
    document.addEventListener('visibilitychange', onShow)
    return () => { stop = true; clearInterval(timer); document.removeEventListener('visibilitychange', onShow) }
  }, [live, pull, dispatch])

  // This device's changes to messages
  useEffect(() => {
    if (!live) return
    for (const m of state.messages) {
      const remote = live.remoteState.get(m.id)
      if (remote !== undefined && remote !== JSON.stringify(stateOf(m))) {
        live.saveState(m).catch((e) => { console.warn('Could not save', e); setStatus('offline') })
      }
    }
  }, [live, state.messages])

  // Sorting sections and rules
  useEffect(() => {
    if (!live || !ready.current) return
    const settings = { sections: state.sections, rules: state.rules }
    if (JSON.stringify(settings) === live.remoteSettings) return
    if (!live.remoteSettings && JSON.stringify(settings.rules) === '[]' && settings.sections.every((s) => s.builtin && !s.hidden)) return
    live.saveSettings(settings).catch((e) => { console.warn('Could not save settings', e); setStatus('offline') })
  }, [live, state.sections, state.rules])

  /** Deleting for good goes to the server explicitly, never inferred from a message missing locally. */
  const send = useCallback((a: Action) => {
    if (live && a.type === 'deleteForever') live.remove(a.id).catch((e) => console.warn('Could not delete', e))
    dispatch(a)
  }, [live, dispatch])

  const openBody = useCallback(async (id: string) => {
    const m = state.messages.find((x) => x.id === id)
    if (!live || !m?.remote || m.bodyLoaded) return
    try { dispatch({ type: 'loaded', id, patch: await live.body(id) }) }
    catch (e) { console.warn('Could not open the message', e); dispatch({ type: 'loaded', id, patch: { body: ['This message couldn’t be opened on this device.'] } }) }
  }, [live, state.messages, dispatch])

  return { status, send, openBody, pull }
}
