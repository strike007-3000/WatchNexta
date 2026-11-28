import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Dev-only stand-in for functions/api/tmdb: adds the token server-side so it never reaches the browser.
const tmdbProxy = () => ({
  name: 'tmdb-proxy',
  configureServer(server: any) {
    server.middlewares.use('/api/tmdb', async (req: any, res: any) => {
      const token = process.env.TMDB_READ_TOKEN
      if (!token) { res.statusCode = 503; return res.end('{"error":"TMDB_READ_TOKEN not set"}') }
      try {
        const r = await fetch('https://api.themoviedb.org/3' + req.url, { headers: { Authorization: `Bearer ${token}` } })
        res.statusCode = r.status
        res.setHeader('content-type', 'application/json')
        res.end(await r.text())
      } catch { res.statusCode = 502; res.end('{"error":"TMDB unreachable"}') } // offline must not kill the dev server
    })
  },
})

export default defineConfig({ plugins: [react(), tailwindcss(), tmdbProxy()] })
