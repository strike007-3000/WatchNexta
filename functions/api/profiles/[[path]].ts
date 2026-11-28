// Cloudflare Pages Function: family profiles with PINs (logic in src/server/profiles.ts). Needs the STORE KV binding.
import { handleProfiles } from '../../../src/server/profiles'

interface Env { STORE?: KVNamespace; PROFILE_SECRET?: string }

// 503 = profiles are off (no STORE), and the app runs single-user. A missing PROFILE_SECRET is a 500, so the app stays locked instead.
export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.STORE) return Response.json({ error: 'Profiles need the STORE binding' }, { status: 503 })
  if (!env.PROFILE_SECRET) return Response.json({ error: 'PROFILE_SECRET not set' }, { status: 500 })
  return handleProfiles(request, env.STORE, env.PROFILE_SECRET)
}
