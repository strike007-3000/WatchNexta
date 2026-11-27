// Cloudflare Pages Function: forwards GET /api/tmdb/* to TMDB with the server-side token.
interface Env { TMDB_READ_TOKEN?: string }

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.TMDB_READ_TOKEN) return Response.json({ error: 'TMDB_READ_TOKEN not set' }, { status: 503 })
  const url = new URL(request.url)
  const path = url.pathname.replace(/^\/api\/tmdb/, '')
  const r = await fetch(`https://api.themoviedb.org/3${path}${url.search}`, {
    headers: { Authorization: `Bearer ${env.TMDB_READ_TOKEN}` },
    cf: { cacheTtl: 86400, cacheEverything: true },
  })
  return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } })
}
