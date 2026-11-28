// Cloudflare Pages Function: Gemini behind POST /api/gemini, so GEMINI_API_KEY never reaches the browser.
// Same body as OpenAI chat/completions in and out; the passphrase gate in _middleware.ts guards it.
interface Env { GEMINI_API_KEY?: string }

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.GEMINI_API_KEY) return Response.json({ error: 'GEMINI_API_KEY not set' }, { status: 503 })
  const { model, messages } = await request.json<{ model?: string; messages: { role: string; content: string }[] }>()
  if (!Array.isArray(messages) || JSON.stringify(messages).length > 40_000) return Response.json({ error: 'Bad request' }, { status: 400 })
  if (model && !/^gem(ini|ma)-[\w.-]+$/.test(model)) return Response.json({ error: 'Bad model' }, { status: 400 })
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GEMINI_API_KEY}` },
    body: JSON.stringify({ model: model || 'gemini-2.5-flash', messages, max_tokens: 2000 }),
  })
  return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json' } })
}
