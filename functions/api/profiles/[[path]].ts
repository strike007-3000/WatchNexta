// Cloudflare Pages Function: family profiles with PINs (logic in src/server/profiles.ts). Needs the STORE KV binding.
import { handleProfiles } from '../../../src/server/profiles'

interface Env { STORE?: KVNamespace; SITE_PASSPHRASE?: string }

export const onRequest: PagesFunction<Env> = ({ request, env }) =>
  env.STORE && env.SITE_PASSPHRASE ? handleProfiles(request, env.STORE, env.SITE_PASSPHRASE) : Promise.resolve(Response.json({ error: 'Profiles need the STORE binding' }, { status: 503 }))
