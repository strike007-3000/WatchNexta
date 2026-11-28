// Cloudflare Pages Function: Gemini behind POST /api/gemini, so GEMINI_API_KEY never reaches the browser.
// Same body as OpenAI chat/completions in and out; the passphrase gate in _middleware.ts guards it.
import { isOwner } from '../../src/server/profiles'

interface Env { GEMINI_API_KEY?: string; STORE?: KVNamespace; SITE_PASSPHRASE?: string }

// Used when Google says the chosen model is overloaded (503) or rate-limited (429).
const FALLBACK = 'gemini-3.5-flash-lite'

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.GEMINI_API_KEY) return Response.json({ error: 'GEMINI_API_KEY not set' }, { status: 503 })
  if (!(await isOwner(env.STORE, env.SITE_PASSPHRASE ?? '', request.headers.get('cookie')))) return Response.json({ error: 'The hosted Gemini key is for the owner profile only' }, { status: 403 })
  if (Number(request.headers.get('content-length')) > 50_000) return Response.json({ error: 'Too large' }, { status: 413 })
  const body = await request.json<{ model?: string; messages: { role: string; content: string }[] }>().catch(() => null)
  const { model, messages } = body ?? {}
  if (!Array.isArray(messages) || JSON.stringify(messages).length > 40_000) return Response.json({ error: 'Bad request' }, { status: 400 })
  if (model && !/^gem(ini|ma)-[\w.-]+$/.test(model)) return Response.json({ error: 'Bad model' }, { status: 400 })
  const call = (m: string) => fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GEMINI_API_KEY}` },
    body: JSON.stringify({ model: m, messages, max_tokens: 2000 }),
  })
  const first = model || 'gemini-2.5-flash'
  let r = await call(first)
  if ((r.status === 503 || r.status === 429) && first !== FALLBACK) r = await call(FALLBACK)
  return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json' } })
}
