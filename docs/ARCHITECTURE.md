# Architecture

WatchNexta is a static Vite + React 19 + TypeScript app with Tailwind v4 and `motion/react`. Everything runs in the browser. Two optional Cloudflare Pages Functions proxy TMDB and Workers AI.

## Layout

| Path | What it does |
|---|---|
| `src/App.tsx` | App shell: tabs (Library, New seasons, For you, Watchlist), header and mobile nav, profile menu (native `popover`, anchored with CSS anchor positioning and a script fallback), sheets and their URL/history sync, filter/sort state, undo toast (pauses while hovered or focused). |
| `src/components/TasteDNA.tsx` | Collapsible filter panel. Filter logic lives in `src/lib/filters.ts`. |
| `src/components/PosterGrid.tsx` | Poster wall. Hover, focus or scroll-centre sets the ambient show. |
| `src/components/ForYouDeck.tsx` | Swipe deck dealt in batches of 10, with match % and end card. Exposes its save/skip through an `actions` ref so the details sheet's buttons share the same undo history. |
| `src/components/DetailSheet.tsx` | Show detail: trailer, ratings, providers. Takes `actions` (top) and `footer` (bottom, for destructive actions). |
| `src/components/Ambient.tsx` | Blurred backdrop; writes the poster colour to the `--amb` CSS variable. `App` passes the `w300` TMDB size, since the blur hides any extra detail. |
| `src/components/Panels.tsx` | Import, Add show and Settings panels. Add show results are two-step: the row toggles a preview (larger poster, synopsis, origin country, taken from the search response, no extra request); the separate Add button fetches details and adds. Loaded on first use (`React.lazy` in `App`), so they and the CSV parser stay out of the first download. |
| `src/components/Profiles.tsx` | `ProfileGate` (runs before `App`: setup, *Who's watching?* picker, PIN entry), `ProfileForm`, DiceBear `Avatar` (`style:seed`, CC0 styles only; a bare seed means Lorelei), `changeProfile`. |
| `src/components/Sheet.tsx` | Modal sheet as a native `<dialog>` opened with `showModal()` (the browser makes the page inert and contains focus; Esc / back gesture fire `cancel`, which the app turns into an animated close). Each open sheet is a browser history entry: `App` keeps the tab and the open sheet in the hash (`#/<tab>/<show id>`, `/~rec:<tmdb id>`, `/~settings`, `/~import`, `/~add`, `/~addProfile`, `/~editProfile`), so Back closes it and refresh or a link reopens it. |
| `src/lib/csv.ts` | Parses IMDb CSV exports into `Show`s. |
| `src/lib/filters.ts` | `Filters`, `NO_FILTERS`, `pass()` and `bucket()`: plain logic, so `npm test` can cover it. |
| `src/lib/enrich.ts` | TMDB client, TVmaze fallback, `stripTags`, concurrency `pool`. |
| `src/lib/library.ts` | `mergeLibrary()`: imports add to the library instead of replacing it, folding duplicates (same id or TMDB id) within the import and against the library. |
| `src/lib/shape.ts` | `validShape(key, value)`: full shape of each saved key (every field the UI reads, nested records included; extra fields and `null` optionals allowed), checked by the server before storing, by the browser before using, and on JSON import (`validLibrary`). |
| `src/lib/score.ts` | `recommend()` scores TMDB candidates by genre affinity and source-show weight (`showWeight`: rating-based, ×2 for 👍, −0.5 for 👎; picks only 👎 shows point to are dropped); `reasonText()` explains a pick. |
| `src/lib/seasons.ts` | New-season logic: `seasonInfo()` reads a TMDB `/tv/{id}` response, `due()` picks shows to re-check, `newSeasons()` applies the ±14-day window and skips seasons your `progress` has started or passed (`seasonHidden`); `thisWeek()` lists next episodes airing in the next 7 days. |
| `src/lib/progress.ts` | Episode progress: `epsOf()` reads a TMDB `/tv/{id}` response; `orDefault` fills in untracked shows; `next`/`back`/`finish`/`jump` step through episodes across season ends; `left`, `caughtUp`, `progressLabel`. |
| `src/components/Progress.tsx` | The *Progress* section in a library show's sheet: a summary line with *Watched* / *That's right*, and an *Edit* panel with a season stepper and a tappable episode grid (a slider for seasons over 30 episodes). |
| `src/lib/store.ts` | `useLocal` IndexedDB hook (moves old localStorage values over once) and `KEYS`. `setProfilePrefix(prefix, id)` scopes local keys per profile and tags sync writes with the profile id. A value that never loaded is never uploaded, so defaults can't overwrite the server copy. |
| `src/server/profiles.ts` | Profile logic shared by Functions and tests: PIN hashing, signed `wc_prof` cookie, `storeKey` (owner keeps original keys, others `p:<id>:<key>`), `isOwner`, `handleProfiles` (list, create, edit own name/avatar, unlock, owner PIN reset, logout). Cookies are signed with `PROFILE_SECRET`, never the site passphrase. `readProfiles` throws on KV errors so they never read as single-user. |
| `src/lib/alerts.ts` | Push alerts: `watched()` picks shows to look up, `alertsFor()` turns a TMDB `/tv/{id}` response into today's premiere or new-episode alert (shows without saved progress count as caught up), `combine()` folds several into one notification. |
| `src/lib/push.ts` | Browser side of push: `pushSupport()` (`install` = iPhone Safari tab, needs Add to Home Screen), `enablePush()` (permission from a tap, registers `public/sw.js`, subscribes, POSTs to `/api/push`, which sends a test), `disablePush()`. Used by Settings → *Notifications*. |
| `src/server/webpush.ts` | Web Push sender on WebCrypto, no dependency: VAPID ES256 JWT, aes128gcm encryption, `validSub()` (https endpoints on known push services only). |
| `functions/api/push.ts` | `GET` VAPID public key, `POST` save a subscription for the signed-in profile (max 10 devices) and send a test, `DELETE` remove one. 503 without `STORE` or VAPID keys. |
| `workers/notify.ts` | Separate Worker on a Cron Trigger (`workers/wrangler.example.toml`). Per run: reads `profiles`, each profile's `push:subs`, `wc:library` and `wc:seasonDismissed`, first retries queued pushes, then looks up the next not-ended shows on TMDB (skips 👎, specials, TMDB status Ended/Canceled, an end year before last year, and ids in `push:ended`, which it adds to whenever TMDB reports a show ended), and sends one combined push per device. Lookups and pushes share 45 outside requests per run (15 kept for pushes); pushes that don't fit, or fail with 429/5xx/network errors, wait in `push:state.queue` for the next run (up to 4 tries, dropped at the end of the day). Today's progress lives in `push:state` so later runs continue and nothing is sent twice. Never writes `wc:*` keys. Drops subscriptions the push service reports gone (404/410). |
| `public/sw.js`, `public/manifest.webmanifest` | Notification-only service worker (no caching) and the web app manifest (`display: standalone`, needed for push on iPhone). The manifest link uses `crossorigin="use-credentials"` so the passphrase cookie is sent. |
| `src/services/aiRecommender.ts` | AI provider presets and `rerank()`. Add a provider by adding a preset. |
| `functions/_middleware.ts` | Passphrase gate (`SITE_PASSPHRASE`) for every route: signed cookie that expires server-side after 30 days, 10 wrong tries per IP per 15 min (counted in `STORE` as `fail:<ip>`), anti-framing headers on Function responses. |
| `functions/api/tmdb/[[path]].ts` | Pages Function proxying TMDB with `TMDB_READ_TOKEN`. |
| `functions/api/store/[key].ts` | GET/PUT for the synced keys in the `STORE` KV namespace, under the signed-in profile's key (401 without one once profiles exist). PUTs must send `x-profile` matching the cookie's profile, else 409. Returns 503 when `STORE` isn't bound. |
| `functions/api/profiles/[[path]].ts` | Profiles: `GET` list + who's signed in, `POST` create (first = owner, then owner-only, max 8), `POST /unlock` (PIN, 5 tries per profile per 15 min, counted as `pinfail:<id>`), `POST /pin` (owner resets any profile's PIN, keeping its id), `POST /me` (signed-in profile changes its own name and avatar; names stay unique, PIN and id unchanged), `POST /logout`. Needs `PROFILE_SECRET`: 500 without it (app stays locked), 503 without `STORE` (app runs single-user). |
| `functions/api/ai.ts` | Pages Function for Workers AI. |
| `functions/api/gemini.ts` | Pages Function proxying Gemini with `GEMINI_API_KEY`; owner profile only (checked via the `PROFILE_SECRET`-signed cookie). |
| `wrangler.example.toml` | Cloudflare config template. Copy to `wrangler.toml` (gitignored) with your own KV id. |
| `test/server.test.ts` | Tests for the session cookie and `validShape`. |
| `scripts/ingest.ts` | Builds `public/library.json` from `data/*.csv`. |
| `public/favicon.svg`, `public/logo.svg`, `public/logo-light.svg` | The mark (two play arrows, the front one amber) and the horizontal lockup for dark and light backgrounds; the wordmark is outlined Bricolage Grotesque 600, so it needs no font. The header draws the same mark inline in `App`, with the front arrow in the live accent (`fill-cue`). |

## Data flow

1. **Library**: `App` loads `wc:library` from IndexedDB (or the server store), else `/library.json` (local dev only; `npm run deploy` drops it). Imports merge into the library. Library edits (including 👍/👎 and the 1–10 *Your rating* segment bar in a show's sheet (native radios, so arrow keys work), which sets or clears `yourRating`) go through `saveShows(cur => …)` so slow requests always edit the current library. Episode progress is `progress: [season, last episode watched (0 = that season not started), episodes in that season?]` on the show, set from the *Progress* panel (`components/Progress.tsx`, which reads episode counts, the last aired episode and the next air date from TMDB `/tv/{id}` when the sheet opens; helpers in `lib/progress.ts`). A show with no saved `progress` is shown as watched up to TMDB's last aired episode, or, if it's in the New tab, up to the end of the season before the new one (nothing is written until you change it). Finishing a season whose next season has aired is stored as `[next season, 0]`. Every change goes through `track()` in `App`, which shows an undo toast. The toast is portalled into the open `<dialog>` when a sheet is open, because a modal dialog makes the rest of the page inert. In the sheet, `Detail` takes `actions` (top: Progress, Skip) and `rate` (below the overview: votes and your rating). Imports and TMDB refreshes keep it. A show added by hand gets `addedAt` (ISO date-time) for the *Recently added* sort; imports never set it, and a merge keeps it.
2. **Filtering**: `pass(show, filters, skip?)` decides visibility. Each control calls it with its own key skipped, so its counts show what selecting that option would give.
3. **Recommendations**: `recommend(shows, exclude)` returns `Rec[]` sorted by `score`, excluding dismissed and saved shows. An optional AI re-rank reorders them.
4. **Deck**: `ForYouDeck` latches a batch of 10 ids. Saves and skips shrink the batch; "Deal 10 more" takes the next 10. Match % = `score / topScore * 98`, clamped to 55–98. With *On my services*, the deck shows only picks whose services are known (fetched for the top 60); Library and the watchlist keep shows with unknown services. Every service TMDB lists is stored, so yours matches even if it isn't in the first few. Undo (`Z`) restores the last 5 swipes to the top of the batch. For the watchlist and the top 10 picks (top 60 while *On my services* is on), `App` fetches `/tv/{id}?append_to_response=watch/providers` and caches status, season count and providers per show in `wc:recInfo` for a week per country; the services filter and card badges read it. Opening any show's sheet also fetches `/tv/{id}/watch/providers` (every country at once) into component state only, never saved, for the country picker and the *On your services* line (`providersByCountry`, `whereOnMine` in `enrich.ts`). A library show's sheet lists its stored `recs` (minus owned and dismissed, and only those sharing a genre) as *More like this*.
5. **New seasons**: once a day per show, `App` calls TMDB `/tv/{id}` (4 at a time) for shows that are running or ended within the past year, and stores every dated season 2+ in `wc:seasons`. A tab left open re-checks when it becomes visible again, and when the date changes (checked every minute and on tab focus) the visit rolls over (`wc:visits`), the daily check runs and the lists recompute. For each show, the earliest season premiering within ±14 days that you haven't marked appears in the New seasons tab, sorted by air date, with the first streaming service in your country (only if `providersRegion` matches; older shows fall back to the library's region). Marking it watched or skipped (button at the top of its detail sheet, also on Coming later cards) stores `tmdbId:season`, so the next season shows again. If your previous visit (`wc:visits`) was more than 14 days ago, the past window stretches back to it (max 365 days) and those seasons are grouped under *While you were away* for the rest of that day. Between those lists, *This week* shows each show's next episode (from `next_episode_to_air`, stored as `ep` in `wc:seasons`) when it airs within 7 days, today first; it leaves out episode 1s, episodes your progress has passed, 👎 shows and shows already in the season lists, and treats untracked shows as caught up. Premieres further than 14 days out appear under *Coming later*. Shows marked 👎 (`vote: -1`) are skipped by the daily check and both lists. Settings → *Re-match shows missing TMDB data* looks up TMDB ids for shows imported via TVmaze.
6. **Push notifications**: the Worker's "today" is the date in its `TZ` var; a season 2+ whose TMDB `air_date` equals it, or any show's `next_episode_to_air`/`last_episode_to_air` with that date, is an alert. Premieres follow the New seasons skip rule (`seasonHidden`); an episode you've already marked watched is skipped; episode 1 of a premiering season is covered by the premiere alert.
7. **Ambient colour**: the focused show's image goes to `Ambient`, which samples its colour into `--amb`. Use it through the `amb-bg`, `amb-text` and `cue-glow` utilities in `src/index.css`.

## Production build

`import.meta.env.PROD` hides the TMDB token field and key-based AI providers in Settings, and ignores any stored TMDB token. Secrets live in Infisical and sync to Cloudflare Pages.

## Persistence (IndexedDB `watchcue`, store `kv`)

Internal names keep the old `watchcue` spelling on purpose: the IndexedDB name, the `wc:` keys, the cookie-signing labels, the Cloudflare Pages project and KV namespace. Renaming them would lose saved data or sign everyone out.

| Key | Holds |
|---|---|
| `wc:library` | Imported or edited library (overrides `library.json`) |
| `wc:upNext` | Saved recommendations (the Watchlist tab; key name kept from when it was called Up next) |
| `wc:dismissed` | Dismissed TMDB ids |
| `wc:settings` | Region, TMDB token, AI settings, chosen streaming services |
| `wc:seasons` | Per TMDB id: every dated season 2+ and its air date, the next episode (`ep`: season, episode, air date), last air date, when it was checked |
| `wc:seasonDismissed` | Hidden new seasons as `tmdbId:season` |
| `wc:visits` | `{ prev, last }` visit days for *While you were away* |
| `wc:recInfo` | Per TMDB id: status, season count, providers, country, fetch time (week-long cache, not synced) |

**Profiles:** `ProfileGate` asks `/api/profiles` who is signed in before `App` mounts. Non-owner profiles use local keys prefixed `p:<id>:` (the owner keeps the originals), and the server stores their synced keys the same way, so nothing mixes. Changing profile clears the `wc_prof` cookie and reloads the page, so no state carries over. Without `/api/profiles` (local dev, or a 503 because `STORE` isn't bound) the app runs single-user as before; any other failure keeps the app locked behind a retry screen. Every sync PUT carries `x-profile` (the tab's profile id); `/api/store` answers 409 if the cookie now names another profile, and the tab drops that write (its pending flag re-uploads it when that profile next opens). A failed upload retries only if no newer value is queued, and a failed startup read still marks later edits pending. KV also holds `push:subs` (per profile, via `storeKey`: push endpoints and their public keys), `push:state` (the notify Worker's progress for today), `push:ended` (TMDB ids the Worker found ended, never looked up again) and `profiles` (names, avatar seeds, salted PIN hashes). Every write to it (create, PIN reset, edit) goes through `saveProfiles`, which re-reads the list just before saving and applies only that one change, so a slow request can't write back a stale copy. KV has no compare-and-swap, so writes landing within the same few milliseconds can still clash; that's accepted for a household.

Values saved by older versions in localStorage are copied to IndexedDB on first load, then removed from localStorage.

**Server sync (optional):** when the `STORE` KV namespace is bound, every key except `wc:settings` and `wc:recInfo` is also saved there (behind the passphrase gate) and read from there first, so all your devices share one library. Uploads are debounced (60 s, flushed when the tab is hidden; keeps a busy family under KV's 1,000 free writes a day, even while bulk-adding) and retried every 60 s until accepted; a `pending:<key>` flag in IndexedDB marks unsynced changes, and while it's set the local copy wins over the server on load. The server answers `{}` for a key it never held (first run: that browser uploads its copy) and keeps a cleared library as `null`, so other devices see the clear instead of re-uploading. Otherwise last write wins; there is no merge. Settings never leave the browser because they can hold API keys. KV rather than D1 because D1 caps a value at 2 MB and the library is one value.

## Design rules

- **Controls**: use the shared utilities in `src/index.css`, never hand-rolled classes. `btn btn-main` for the one main action in a view, `btn btn-2` for secondary actions, `btn btn-ghost` for quiet ones, `chip` for toggles (set `aria-pressed`; selected is white), `field` for text inputs and selects, `link` for text links. All are 44px tall; disabled is 40% opacity. On the page background (not in a sheet) add `bg-ink-2/70` to chips and fields.
- **Colour meaning**: the poster-driven accent (`--amb`, `amb-bg`/`amb-text`) marks the current tab, the one main action, focus and ambience. Your own data (your rating, your progress) uses the fixed `mine` colour (`bg-mine`/`text-mine`). Filters and toggles that are on are white.
- **Choices**: up to about six options are chips or a stepper; longer lists are one `field` select. Numbered scales (your rating, episodes) are grids of `rounded-md` cells, amber when filled.
- **Ratings**: your rating is a whole number (`8`), site ratings have one decimal (`8.6`). Bars are 6px tall.
- **Sheet sections** are unboxed, each headed by an `eyebrow` heading.

- Fonts: Bricolage Grotesque (`.display`), Instrument Sans (body), IBM Plex Mono (`.num`, `.eyebrow`).
- Accent colour comes only from `--amb`; neutral controls use `paper`/`ink` tokens.
- Respect `prefers-reduced-motion` (`useReducedMotion`) and keep visible keyboard focus.
- Minimum text 11px; touch targets at least 28px, 40px+ for primary actions.

## Private data

`data/`, `public/library.json`, `.env` and `.cache/` are gitignored. Never commit them.
