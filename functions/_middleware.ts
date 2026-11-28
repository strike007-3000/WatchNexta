// Cloudflare Pages middleware: one shared passphrase (SITE_PASSPHRASE) gates every page, asset and API route.
interface Env { SITE_PASSPHRASE?: string; STORE?: KVNamespace }

const COOKIE = 'wc_pass'
const DAYS = 30
const MAX_FAILS = 10 // per IP per 15 minutes, counted in KV when STORE is bound

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
async function hmac(secret: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(`watchcue:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)))
}
/** Cookie value `<issued ms>.<signature>`: the server rejects it after DAYS, even if a copy outlives the browser cookie. */
export const issue = async (secret: string, now = Date.now()) => `${now}.${await hmac(secret, String(now))}`
export async function valid(secret: string, token: string, now = Date.now()) {
  const [ts, sig] = token.split('.')
  const age = now - Number(ts)
  return !!sig && age >= 0 && age < DAYS * 864e5 && sig === await hmac(secret, ts)
}

const NO_FRAME = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" }
const form = (error = '', status = 401) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WatchNexta</title>
<body style="font:16px system-ui;background:#111;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0">
<form method="post" style="display:grid;gap:12px;width:min(320px,90vw)">
<label for="p">Passphrase</label>
<input id="p" name="passphrase" type="password" autofocus required style="padding:10px;font:inherit">
<button style="padding:10px;font:inherit">Enter</button>
${error && `<p role="alert" style="color:#f88;margin:0">${error}</p>`}
</form></body>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...NO_FRAME } })

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  // Fail closed: no passphrase configured means nobody gets in.
  if (!env.SITE_PASSPHRASE) return new Response('SITE_PASSPHRASE not set', { status: 503 })
  const token = (request.headers.get('cookie') ?? '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
  if (token && await valid(env.SITE_PASSPHRASE, token)) {
    // _headers only covers static files; add anti-framing to Function responses too.
    const r = await next()
    const res = new Response(r.body, r)
    for (const [k, v] of Object.entries(NO_FRAME)) if (!res.headers.has(k)) res.headers.set(k, v)
    return res
  }

  if (request.method === 'POST' && request.headers.get('content-type')?.includes('form')) {
    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown', failKey = `fail:${ip}`
    const fails = Number(await env.STORE?.get(failKey) ?? 0)
    if (fails >= MAX_FAILS) return form('Too many attempts. Try again in 15 minutes.', 429)
    const given = String((await request.formData()).get('passphrase') ?? '')
    if (await hmac(env.SITE_PASSPHRASE, given) === await hmac(env.SITE_PASSPHRASE, env.SITE_PASSPHRASE)) { // compare digests, not raw strings
      return new Response(null, { status: 303, headers: {
        location: new URL(request.url).pathname,
        'set-cookie': `${COOKIE}=${await issue(env.SITE_PASSPHRASE)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}`,
      } })
    }
    await env.STORE?.put(failKey, String(fails + 1), { expirationTtl: 900 }).catch(() => {}) // KV write-rate limit: a lost count beats a 500
    return form('Wrong passphrase.')
  }
  return form()
}
