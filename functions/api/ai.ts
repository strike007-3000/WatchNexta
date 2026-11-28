// Cloudflare Pages Function: Workers AI behind POST /api/ai (OpenAI-style messages in, { response } out).
// Put the site behind Cloudflare Access, or anyone with the URL can spend your daily Workers AI allowance.
interface Env { AI: Ai }

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (Number(request.headers.get('content-length')) > 50_000) return Response.json({ error: 'Too large' }, { status: 413 })
  const body = await request.json<{ model?: string; messages: { role: string; content: string }[] }>().catch(() => null)
  const { model, messages } = body ?? {}
  if (!Array.isArray(messages) || JSON.stringify(messages).length > 40_000) return Response.json({ error: 'Bad request' }, { status: 400 })
  // Known text-model families only, so the passphrase can't be used to run costly image or audio models.
  if (model && !/^@cf\/(meta|mistral|mistralai|qwen|google|deepseek-ai|openai|ibm-granite|microsoft)\/[\w.-]+$/.test(model)) return Response.json({ error: 'Bad model' }, { status: 400 })
  const out = await env.AI.run((model || '@cf/meta/llama-3.3-70b-instruct-fp8-fast') as any, { messages, max_tokens: 2000 })
  return Response.json(out)
}
