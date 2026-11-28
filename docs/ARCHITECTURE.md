# Architecture

WatchCue is a static Vite + React 19 + TypeScript app with Tailwind v4 and `motion/react`. Everything runs in the browser. Two optional Cloudflare Pages Functions proxy TMDB and Workers AI.

## Layout

| Path | What it does |
|---|---|
| `src/App.tsx` | App shell: tabs (Library, For you, Up next), header and mobile nav, sheets, filter/sort state, undo toast. |
| `src/components/TasteDNA.tsx` | Collapsible filter panel. Re-exports the filter logic from `src/lib/filters.ts`. |
| `src/components/PosterGrid.tsx` | Poster wall. Hover, focus or scroll-centre sets the ambient show. |
| `src/components/ForYouDeck.tsx` | Swipe deck dealt in batches of 10, with match % and end card. |
| `src/components/DetailSheet.tsx` | Show detail: trailer, ratings, providers. Takes `actions` (top) and `footer` (bottom, for destructive actions). |
| `src/components/Ambient.tsx` | Blurred backdrop; writes the poster colour to the `--amb` CSS variable. |
| `src/components/Panels.tsx` | Import, Add show and Settings panels. |
| `src/components/Sheet.tsx` | Accessible modal sheet. |
| `src/lib/csv.ts` | Parses IMDb CSV exports into `Show`s. |
| `src/lib/filters.ts` | `Filters`, `NO_FILTERS`, `pass()` and `bucket()`: plain logic, so `npm test` can cover it. |
| `src/lib/enrich.ts` | TMDB client, TVmaze fallback, `stripTags`, concurrency `pool`. |
| `src/lib/score.ts` | `recommend()` scores TMDB candidates by genre affinity and source-show weight; `reasonText()` explains a pick. |
| `src/lib/store.ts` | `useLocal` localStorage hook and `KEYS`. |
| `src/services/aiRecommender.ts` | AI provider presets and `rerank()`. Add a provider by adding a preset. |
| `functions/_middleware.ts` | Passphrase gate (`SITE_PASSPHRASE`) for every route on the deployed site. |
| `functions/api/tmdb/[[path]].ts` | Pages Function proxying TMDB with `TMDB_READ_TOKEN`. |
| `functions/api/ai.ts` | Pages Function for Workers AI. |
| `functions/api/gemini.ts` | Pages Function proxying Gemini with `GEMINI_API_KEY`. |
| `scripts/ingest.ts` | Builds `public/library.json` from `data/*.csv`. |

## Data flow

1. **Library**: `App` loads `wc:library` from localStorage, else `/library.json`. Imports and edits are saved to localStorage only.
2. **Filtering**: `pass(show, filters, skip?)` decides visibility. Each control calls it with its own key skipped, so its counts show what selecting that option would give.
3. **Recommendations**: `recommend(shows, exclude)` returns `Rec[]` sorted by `score`, excluding dismissed and saved shows. An optional AI re-rank reorders them.
4. **Deck**: `ForYouDeck` latches a batch of 10 ids. Saves and skips shrink the batch; "Deal 10 more" takes the next 10. Match % = `score / topScore * 98`, clamped to 55–98.
5. **Ambient colour**: the focused show's image goes to `Ambient`, which samples its colour into `--amb`. Use it through the `amb-bg`, `amb-text` and `cue-glow` utilities in `src/index.css`.

## Production build

`import.meta.env.PROD` hides the TMDB token field and key-based AI providers in Settings, and ignores any stored TMDB token. Secrets live in Infisical and sync to Cloudflare Pages.

## Persistence (localStorage)

| Key | Holds |
|---|---|
| `wc:library` | Imported or edited library (overrides `library.json`) |
| `wc:upNext` | Saved recommendations |
| `wc:dismissed` | Dismissed TMDB ids |
| `wc:settings` | Region, TMDB token, AI settings |

## Design rules

- Fonts: Bricolage Grotesque (`.display`), Instrument Sans (body), IBM Plex Mono (`.num`, `.eyebrow`).
- Accent colour comes only from `--amb`; neutral controls use `paper`/`ink` tokens.
- Respect `prefers-reduced-motion` (`useReducedMotion`) and keep visible keyboard focus.
- Minimum text 11px; touch targets at least 28px, 40px+ for primary actions.

## Private data

`data/`, `public/library.json`, `.env` and `.cache/` are gitignored. Never commit them.
