import { useEffect, useState, type ReactNode } from 'react'
import { setProfilePrefix } from '../lib/store'

export type { PublicProfile } from '../server/profiles'
import type { PublicProfile } from '../server/profiles'

// DiceBear styles that need no credit line (CC0). Saved as `style:seed`; a bare seed is an older Lorelei avatar.
export const STYLES = { notionists: 'Sketch', 'open-peeps': 'Peeps', lorelei: 'Lorelei', thumbs: 'Blobs', 'pixel-art': 'Pixel' } as const
type Style = keyof typeof STYLES
/** DiceBear avatar URL. The seed is random, never the person's name. */
export function avatarUrl(avatar: string) {
  const [s, seed] = avatar.includes(':') ? avatar.split(':', 2) : ['lorelei', avatar]
  return `https://api.dicebear.com/11.x/${s in STYLES ? s : 'lorelei'}/svg?seed=${encodeURIComponent(seed)}`
}
const seeds = () => Array.from({ length: 6 }, () => crypto.randomUUID().slice(0, 8))
const post = (path: string, body?: object) => fetch(`/api/profiles${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? `Something went wrong on the server (error ${r.status}). Try again.`); return j })

export const Avatar = ({ seed, size = 40 }: { seed: string; size?: number }) => (
  <img src={avatarUrl(seed)} alt="" width={size} height={size} className="shrink-0 rounded-full bg-paper/10" style={{ width: size, height: size }} />
)

/** Signs out of the profile (not the site) and goes back to the picker. A reload keeps one profile's state from leaking into the next. */
export const changeProfile = () => post('/logout').finally(() => location.reload())

const pinInput = 'min-h-12 w-full rounded-xl bg-ink-2/70 px-4 text-center text-2xl tracking-[0.5em] ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-cue num'
/** Shown while profiles or the library load, so the first paint isn't an empty page. */
export const Loading = ({ label = 'Loading…' }: { label?: string }) => {
  // Appears only after 300 ms, so a fast load doesn't flash it.
  const [show, setShow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setShow(true), 300); return () => clearTimeout(t) }, [])
  return (
    <div role="status" aria-busy="true" className="grid min-h-[60dvh] place-items-center">
      <span className={`flex items-center gap-3 text-sm text-dim transition-opacity ${show ? 'opacity-100' : 'opacity-0'}`}><span aria-hidden className="size-2.5 animate-pulse rounded-full amb-bg" />{label}</span>
    </div>
  )
}
const Shell = ({ children }: { children: ReactNode }) => <main className="mx-auto grid min-h-dvh max-w-xl place-items-center px-5 py-10">{children}</main>

/** Name, avatar and PIN. Used for the first (owner) profile and when the owner adds someone; with `edit`, changes your own name and avatar (no PIN). */
export function ProfileForm({ first, edit, onDone }: { first?: boolean; edit?: PublicProfile; onDone: (p: PublicProfile) => void }) {
  // A saved avatar is `style:seed`, or a bare seed for an older Lorelei one.
  const [curStyle, curSeed] = edit ? (edit.avatar.includes(':') ? edit.avatar.split(':', 2) : ['lorelei', edit.avatar]) : []
  const [name, setName] = useState(edit?.name ?? '')
  const [style, setStyle] = useState<Style>(curStyle && curStyle in STYLES ? curStyle as Style : 'notionists')
  const [options, setOptions] = useState(() => curSeed ? [curSeed, ...seeds().slice(1)] : seeds())
  const [seed, setSeed] = useState(options[0])
  const avatar = `${style}:${seed}`
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { onDone((await (edit ? post('/me', { name, avatar }) : post('', { name, avatar, pin }))).profile) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="w-full space-y-6">
      <div>
        <h2 className="display text-4xl">{edit ? 'Edit profile' : first ? 'Create your profile' : 'Add a profile'}</h2>
        <p className="mt-2 text-sm text-dim">{edit ? 'Change your name or avatar. Your library, PIN and settings stay as they are.' : first ? 'Your current library, Up next and settings become yours. Set a PIN so only you can open it; then you can add family members.' : 'Their profile starts empty, with its own PIN. Nothing is shared between profiles.'}</p>
      </div>
      <label className="block space-y-2"><span className="text-sm font-medium">Name</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={24} required className="min-h-11 w-full rounded-xl bg-ink-2/70 px-4 ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-cue" />
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Avatar</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Avatar style">
          {(Object.keys(STYLES) as Style[]).map(s => (
            <button key={s} type="button" onClick={() => setStyle(s)} aria-pressed={style === s} className={`min-h-10 rounded-full px-3.5 text-sm ring-1 transition ${style === s ? 'bg-paper text-ink ring-paper' : 'ring-line text-paper/75 hover:text-paper'}`}>{STYLES[s]}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {options.map((s, i) => (
            <button key={s} type="button" onClick={() => setSeed(s)} aria-pressed={seed === s} aria-label={`${STYLES[style]} avatar ${i + 1} of ${options.length}`} className={`rounded-full p-0.5 ring-2 transition ${seed === s ? 'ring-cue' : 'ring-transparent hover:ring-line'}`}><Avatar seed={`${style}:${s}`} size={52} /></button>
          ))}
          <button type="button" onClick={() => { const n = seeds(); setOptions(n); setSeed(n[0]) }} className="min-h-11 rounded-full px-4 text-sm text-dim ring-1 ring-line hover:text-paper">Shuffle</button>
        </div>
      </fieldset>
      {!edit && <label className="block space-y-2"><span className="text-sm font-medium">PIN <span className="text-dim">(4–6 digits)</span></span>
        <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="new-password" type="password" required minLength={4} className={pinInput} />
      </label>}
      {err && <p role="alert" className="text-sm text-cut">{err}</p>}
      <button disabled={busy} className="min-h-12 w-full rounded-full amb-bg font-medium text-ink disabled:opacity-50">{busy ? 'Saving…' : edit ? 'Save changes' : first ? 'Create and continue' : 'Add profile'}</button>
    </form>
  )
}

/** Owner only: set a new PIN for any profile (theirs included). The profile keeps its id, so its data stays. */
export function ResetPin() {
  const [profiles, setProfiles] = useState<PublicProfile[]>([])
  const [id, setId] = useState('')
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { fetch('/api/profiles').then(r => r.json()).then(j => { setProfiles(j.profiles); setId(j.profiles[0]?.id ?? '') }, () => setMsg('Could not load profiles')) }, [])
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg('')
    try { const { profile } = await post('/pin', { id, pin }); setMsg(`New PIN set for ${profile.name}.`); setPin('') } catch (x) { setMsg((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="w-full space-y-4">
      <div><h2 className="display text-3xl">Reset a PIN</h2><p className="mt-2 text-sm text-dim">For a forgotten PIN. Their library stays as it is.</p></div>
      <label className="block space-y-2"><span className="text-sm font-medium">Profile</span>
        <select value={id} onChange={e => setId(e.target.value)} className="min-h-11 w-full rounded-xl bg-ink-2/70 px-4 ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-cue">
          {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block space-y-2"><span className="text-sm font-medium">New PIN <span className="text-dim">(4–6 digits)</span></span>
        <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="new-password" type="password" required minLength={4} className={pinInput} />
      </label>
      {msg && <p role="status" className="text-sm text-dim">{msg}</p>}
      <button disabled={busy || !id || pin.length < 4} className="min-h-12 w-full rounded-full ring-1 ring-line font-medium disabled:opacity-50">{busy ? 'Saving…' : 'Set new PIN'}</button>
    </form>
  )
}

function Unlock({ p, onBack }: { p: PublicProfile; onBack: () => void }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { await post('/unlock', { id: p.id, pin }); location.reload() } catch (x) { setErr((x as Error).message); setPin(''); setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="w-full max-w-xs space-y-5 text-center">
      <div className="flex flex-col items-center gap-3"><Avatar seed={p.avatar} size={96} /><h2 className="display text-3xl">{p.name}</h2></div>
      <label className="block space-y-2"><span className="text-sm text-dim">Enter PIN</span>
        <input autoFocus value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="current-password" type="password" className={pinInput} />
      </label>
      {err && <p role="alert" className="text-sm text-cut">{err}</p>}
      <button disabled={busy || pin.length < 4} className="min-h-12 w-full rounded-full amb-bg font-medium text-ink disabled:opacity-50">{busy ? 'Checking…' : 'Open'}</button>
      <button type="button" onClick={onBack} className="min-h-11 text-sm text-dim hover:text-paper">Back to profiles</button>
    </form>
  )
}

/**
 * Runs before the app: asks the server who is signed in. No profiles service (local dev, no STORE) = the app as before.
 * Any other failure (timeout, KV error) stays locked: falling back would show the owner's cached library to whoever is at the screen.
 * Otherwise: first-run setup, the profile picker, or the app for the signed-in profile.
 */
export function ProfileGate({ children }: { children: (me: PublicProfile | null) => ReactNode }) {
  const [state, setState] = useState<{ profiles: PublicProfile[]; me: string | null } | 'off' | 'error' | null>(null)
  const [pick, setPick] = useState<PublicProfile>()
  const [tries, setTries] = useState(0)
  useEffect(() => {
    fetch('/api/profiles', { signal: AbortSignal.timeout(8000) })
      .then(r => r.status === 503 || (r.ok && !r.headers.get('content-type')?.includes('json')) ? 'off' : r.ok ? r.json() : 'error')
      .then(setState, () => setState('error'))
  }, [tries])
  if (!state) return <Shell><Loading /></Shell>
  if (state === 'off') return <>{children(null)}</>
  if (state === 'error') return (
    <Shell><div role="alert" className="space-y-4 text-center">
      <p>Couldn't reach profiles. Your library stays locked until they load.</p>
      <button onClick={() => { setState(null); setTries(t => t + 1) }} className="min-h-12 rounded-full amb-bg px-6 font-medium text-ink">Try again</button>
    </div></Shell>
  )
  const me = state.profiles.find(p => p.id === state.me)
  if (me) { setProfilePrefix(me.owner ? '' : `p:${me.id}:`, me.id); return <>{children(me)}</> }
  if (!state.profiles.length) return <Shell><ProfileForm first onDone={() => location.reload()} /></Shell>
  if (pick) return <Shell><Unlock p={pick} onBack={() => setPick(undefined)} /></Shell>
  return (
    <Shell>
      <div className="w-full text-center">
        <h1 className="display mb-10 text-5xl">Who's watching?</h1>
        <ul className="flex flex-wrap justify-center gap-6">
          {state.profiles.map(p => (
            <li key={p.id}><button onClick={() => setPick(p)} className="group flex w-28 flex-col items-center gap-3">
              <span className="rounded-full ring-2 ring-transparent transition group-hover:ring-cue group-focus-visible:ring-cue"><Avatar seed={p.avatar} size={96} /></span>
              <span className="text-paper/80 group-hover:text-paper">{p.name}</span>
            </button></li>
          ))}
        </ul>
      </div>
    </Shell>
  )
}
