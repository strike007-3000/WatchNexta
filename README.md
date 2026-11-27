# WatchCue

Import your IMDb history, see your taste laid out, and swipe through series picked from the shows you already love.

- **Taste DNA**: a one-line filter bar that opens into rating bars, genre chips (match **All** or **Any**) and a decade scrubber, all filtering your library live.
- **Ambient cinema**: the page takes on the colour and blurred image of whichever show you're looking at.
- **Tonight's 10**: a swipe deck of TMDB recommendations dealt ten at a time, each with a match percentage and the shows that led to it. Right saves to Up next, left skips.
- **Undo**: removing a show from your library can be undone for a few seconds.
- **Bring your own data**: drop any IMDb CSV export into the app. It's parsed in your browser and never uploaded.
- **Optional AI**: re-rank picks with Gemini, Claude, OpenAI, OpenRouter, a local Ollama/LM Studio model, or Cloudflare Workers AI.

No personal data lives in this repo. `data/`, `public/library.json`, `.env` and `.cache/` are gitignored.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173, then import a CSV or try the sample shows.

### TMDB (posters, trailers, where to stream, recommendations)

Get a free **API Read Access Token** at https://www.themoviedb.org/settings/api. Then either:

- paste it in the app under **Settings**, where it's stored in your browser only, or
- set `TMDB_READ_TOKEN` in the environment (see `.env.example`) so the dev server proxies TMDB for you.

Without TMDB the app uses TVmaze for posters and summaries, and recommendations are off.

With [Infisical](https://infisical.com) (EU cloud shown):

```bash
infisical login --domain=https://eu.infisical.com
infisical init
npm run dev:secrets
```

### Pre-build your own library (optional)

Put your IMDb exports in `./data/*.csv`, then:

```bash
TMDB_READ_TOKEN=... WATCH_REGION=GB npm run ingest   # or: npm run ingest:secrets
```

This writes `public/library.json`, which the app loads on start. Responses are cached in `.cache/`, so re-runs are instant.

## Deploy to Cloudflare Pages

```bash
npm run build
npx wrangler pages deploy dist
npx wrangler pages secret put TMDB_READ_TOKEN
```

`functions/api/tmdb` proxies TMDB with your token and `functions/api/ai.ts` serves Workers AI. Both run as Pages Functions.

**Heads up:** if you build with your own `library.json`, anyone with the URL can see your library and use your Workers AI allowance. Put the site behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) (free for personal use) to keep it to yourself.

## Docs

- [Architecture](docs/ARCHITECTURE.md): how the code is laid out and how data flows.
- [Changelog](CHANGELOG.md): what changed and when.
- [Security policy](SECURITY.md) and [Privacy policy](PRIVACY.md).

## Tests

```bash
npm test
```

## Credits

This product uses the TMDB API but is not endorsed or certified by TMDB. Show data also from [TVmaze](https://www.tvmaze.com) (CC BY-SA). Not affiliated with IMDb.

MIT licensed.
