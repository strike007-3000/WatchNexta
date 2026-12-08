/**
 * Bring-your-own-model adapter. Every provider is either OpenAI-compatible, Anthropic, or our Cloudflare route.
 * To add a provider, add one preset below.
 */
export type AiKind = 'openai' | 'anthropic' | 'cloudflare'
export interface AiPreset { id: string; label: string; kind: AiKind; baseUrl: string; model: string; needsKey: boolean }
export interface AiSettings { preset: string; apiKey?: string; model?: string; baseUrl?: string }

export const PRESETS: AiPreset[] = [
  { id: 'cloudflare', label: 'Cloudflare Workers AI (hosted)', kind: 'cloudflare', baseUrl: '/api/ai', model: '@cf/ibm-granite/granite-4.0-h-micro', needsKey: false },
  { id: 'gemini-hosted', label: 'Google Gemini (hosted key)', kind: 'cloudflare', baseUrl: '/api/gemini', model: 'gemini-2.5-flash', needsKey: false },
  { id: 'gemini', label: 'Google Gemini', kind: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', needsKey: true },
  { id: 'anthropic', label: 'Anthropic Claude', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5', needsKey: true },
  { id: 'openai', label: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5-mini', needsKey: true },
  { id: 'openrouter', label: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openrouter/auto', needsKey: true },
  { id: 'ollama', label: 'Ollama (local)', kind: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2', needsKey: false },
  { id: 'lmstudio', label: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://localhost:1234/v1', model: 'local-model', needsKey: false },
]

export const presetOf = (s: AiSettings) => PRESETS.find(p => p.id === s.preset)

/** Sends a system + user prompt and returns the model's text reply. */
export async function ask(s: AiSettings, system: string, user: string): Promise<string> {
  const p = presetOf(s)
  if (!p) throw new Error('Pick an AI provider in Settings first.')
  const base = s.baseUrl || p.baseUrl, model = s.model || p.model
  if (p.needsKey && !s.apiKey) throw new Error(`Add your ${p.label} API key in Settings.`)

  if (p.kind === 'anthropic') {
    const r = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': s.apiKey!, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: 2000, system, messages: [{ role: 'user', content: user }] }),
    })
    if (!r.ok) throw new Error(`${p.label} replied ${r.status}: ${(await r.text()).slice(0, 200)}`)
    return (await r.json()).content.map((c: any) => c.text ?? '').join('')
  }

  const r = await fetch(p.kind === 'cloudflare' ? base : `${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(s.apiKey ? { authorization: `Bearer ${s.apiKey}` } : {}) },
    body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  })
  if (!r.ok) throw new Error(`${p.label} replied ${r.status}: ${(await r.text()).slice(0, 200)}`)
  const j = await r.json()
  return stripThinking(j.choices?.[0]?.message?.content ?? j.response ?? '')
}

/** Drops reasoning blocks some models (Gemma, DeepSeek, Qwen) put in the reply text, even if unclosed. */
export const stripThinking = (t: string) => t.replace(/<(thought|think)>[\s\S]*?(<\/\1>|$)/g, '').trim()

/**
 * Re-ranks candidates for a free-text request. The model may only return ids from the list, so it can't invent shows.
 */
export async function rerank(s: AiSettings, request: string, liked: string[], candidates: { id: number; title: string; genres: string[]; year?: number }[]) {
  const system = 'You recommend TV series. Reply with JSON only: [{"id":number,"why":string}], best first, at most 12 items. Only use ids from the candidate list. Each "why" is one short sentence that names a show the user watched.'
  const user = `Shows I watched: ${liked.slice(0, 80).join('; ')}\n\nWhat I want now: ${request || 'my best next binge'}\n\nCandidates:\n${candidates.map(c => `${c.id} | ${c.title} (${c.year ?? '?'}) | ${c.genres.join(', ')}`).join('\n')}`
  return parseRerank(await ask(s, system, user), candidates.map(c => c.id))
}

/** Pulls the [{id, why}] array out of a chatty reply and keeps only ids we offered, each once. */
export function parseRerank(text: string, ids: number[]) {
  const bad = new Error('The model did not return a list. Try again or pick another model.')
  // Non-greedy and anchored on "[{" so bracketed prose around the array is ignored.
  const json = text.match(/\[\s*\{[\s\S]*?\}\s*\]/)?.[0]
  if (!json) throw bad
  let list: { id: number; why: string }[]
  try { list = JSON.parse(json) } catch { throw bad }
  const valid = new Set(ids)
  // delete() also drops repeats: small models sometimes list the same id twice.
  return list.filter(x => valid.delete(Number(x.id))).map(x => ({ id: Number(x.id), why: String(x.why) }))
}
