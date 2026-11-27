// Cloudflare Pages middleware: one shared passphrase (SITE_PASSPHRASE) gates every page, asset and API route.
interface Env { SITE_PASSPHRASE?: string }

const COOKIE = 'wc_pass'

async function digest(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`watchcue:${s}`))
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
}

const form = (error = '') => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WatchCue</title>
<body style="font:16px system-ui;background:#111;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0">
<form method="post" style="display:grid;gap:12px;width:min(320px,90vw)">
<label for="p">Passphrase</label>
<input id="p" name="passphrase" type="password" autofocus required style="padding:10px;font:inherit">
<button style="padding:10px;font:inherit">Enter</button>
${error && `<p role="alert" style="color:#f88;margin:0">${error}</p>`}
</form></body>`, { status: 401, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  // Fail closed: no passphrase configured means nobody gets in.
  if (!env.SITE_PASSPHRASE) return new Response('SITE_PASSPHRASE not set', { status: 503 })
  const want = await digest(env.SITE_PASSPHRASE)
  const cookie = request.headers.get('cookie') ?? ''
  if (cookie.split(/;\s*/).includes(`${COOKIE}=${want}`)) return next()

  if (request.method === 'POST' && request.headers.get('content-type')?.includes('form')) {
    const given = String((await request.formData()).get('passphrase') ?? '')
    if ((await digest(given)) === want) {
      return new Response(null, { status: 303, headers: {
        location: new URL(request.url).pathname,
        'set-cookie': `${COOKIE}=${want}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`,
      } })
    }
    return form('Wrong passphrase.')
  }
  return form()
}
