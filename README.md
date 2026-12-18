<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/logo.svg">
    <img src="public/logo-light.svg" alt="WatchNexta" width="204" height="40">
  </picture>
</p>

# WatchNexta

Import your IMDb history, see your taste laid out, and swipe through series picked from the shows you already love.

## About

WatchNexta is a private, self-hosted TV companion for one household. It starts from what you have already watched (an IMDb export), not from ratings or a sign-up questionnaire, and turns that history into three things:

- **What to watch next**: recommendations drawn from shows people with your history went on to watch, filtered to the services you pay for.
- **What's back**: new seasons of your shows, including the ones that aired while you weren't looking.
- **Where to watch it**: streaming services in your country, or in any other.

The name says what it does: what to watch next, from what you've already watched. It was called WatchCue until November 2026 and was renamed to avoid clashing with an unrelated App Store app of that name. It runs on Cloudflare's free tier behind a passphrase, with separate PIN-protected profiles for each person in the family. It is not a public service, and there are no accounts, ads or tracking.

- **Taste DNA**: a one-line filter bar that opens into rating bars, genre chips (match **All** or **Any**) and a decade scrubber, all filtering your library live.
- **Ambient cinema**: the page takes on the colour and blurred image of whichever show you're looking at.
- **Tonight's 10**: a swipe deck of TMDB recommendations dealt ten at a time, each with a match percentage and the shows that led to it. Right saves to Watchlist, left skips.
- **On air**: a tab of shows in your library with a new season airing in the past or next two weeks, plus *This week*: next episodes airing in the coming 7 days, with the air date and where it streams in your country. Seasons that aired since your last visit are grouped under *While you were away*, so nothing is missed while the app is closed. Refreshed from TMDB once a day. Mark a season watched (or skip an upcoming one) and it stays off the list until the next season.
- **Undo**: removing a show from your library can be undone for a few seconds; in For you, `Z` or the Undo button takes back your last few saves or skips, including ones made from a show's details.
- **Links and Back**: the address bar follows the tab and any open sheet (a show, a pick, Settings), so refresh keeps your place, Back closes a sheet, and a link reopens it.
- **👍 / 👎**: mark a library show *Loved it* (counts double for picks) or *Dropped* (pushes its picks down, no new-season alerts). No ratings needed, but you can set or clear your own 1–10 rating on any library show (imported, starter or added by hand); it weights your picks and the *Top rated* sort.
- **My services**: choose your streaming services in Settings and filter Library, For you and Watchlist to what you can watch now. Library shows and Watchlist picks whose services aren't known for your country yet (e.g. right after changing country) stay visible.
- **Add a show**: search TMDB (or TVmaze without a key) by title (the library's *Recently added* sort lists hand-added shows newest first); tap a result to preview its poster, synopsis and country before adding, so same-name shows are easy to tell apart. **+ Add** adds in one tap.
- **Progress**: each show's sheet shows where you are ("S5 · E2 of 8 · 6 left this season") with a one-tap *Watched* button that rolls into the next season. *Edit* opens a season stepper and a grid of episodes to tap. Library shows start as caught up to what has aired, and New-season shows as caught up to the season before (confirm with *That's right*). Every change can be undone, and library tiles show where you are.
- **Continue watching**: a strip above the library filters collects the shows you're partway through — where you are, and a one-tap *Watched* button. Only shows with something to watch now appear (a backlog, or an episode that has already aired), most overdue first; caught-up ones wait for On air's *This week*; it hides itself when there's nothing in flight.
- **More like this**: each library show's sheet lists similar shows; *Coming later* on the On air tab lists premieres further out (each can be skipped from its sheet); cards show status and season count (e.g. *Canceled · 1 season*).
- **Any country**: a show's sheet lets you switch country to see where it streams, and lists the countries where your own services carry it.
- **Family profiles**: each person picks their profile and opens it with a PIN; libraries, Watchlist, votes and settings are separate. Needs the `STORE` KV namespace.
- **Mood chips**: one-tap AI re-rank prompts when AI picks are on.
- **Bring your own data**: drop any IMDb CSV export into the app. It's parsed in your browser and added to your library, never replacing it. A WatchNexta JSON export restores a library the same way; you can drop JSON and CSV files together, and shows that appear more than once are merged.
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

This writes `public/library.json`, which the app loads on start in local dev. `npm run deploy` leaves it out of the deployed site so your history is never a public file; import it there instead (the Import panel takes WatchNexta JSON as well as IMDb CSV). Responses are cached in `.cache/`, so re-runs are instant.

## Deploy to Cloudflare Pages (free tier)

1. **Create the project** (once): `cp wrangler.example.toml wrangler.toml` (gitignored, so your ids stay out of git), `npx wrangler login`, then `npx wrangler pages project create watchcue --production-branch main`.
2. **Secrets in Infisical** (`prod` env): `TMDB_READ_TOKEN`, `SITE_PASSPHRASE` and, with `STORE` bound, `PROFILE_SECRET` (a long random string, e.g. `openssl rand -hex 32`; it signs profile cookies and must differ from the passphrase).
3. **Sync to Cloudflare**: in Infisical, *Integrations → Secret Syncs → Add → Cloudflare Pages*. Create a Cloudflare app connection with an API token that has **Account → Cloudflare Pages → Edit**, pick project `watchcue`, environment `production`, source env `prod`, path `/`. Enable auto-sync.
4. **Create the database** (needed to keep one library across devices): run `npx wrangler kv namespace create watchcue-store`, paste the printed id into the `[[kv_namespaces]]` block in `wrangler.toml` and uncomment it. Then open the deployed site and import your shows; they're saved there. (Drop `public/library.json` or a Settings → Export file on the Import panel to restore a library.) Without this step the app still works, but your library lives only in that browser.
5. **Fail closed**: in the Cloudflare dashboard, *Workers & Pages → watchcue → Settings → Functions*, set the request limit behaviour to **Fail closed**, so the site stops instead of serving files without the passphrase when the free Functions quota runs out.
6. **Deploy**: `npm run deploy` (uses the wrangler version pinned in `package.json`).

Everything is gated by `functions/_middleware.ts`: visitors must enter `SITE_PASSPHRASE` once (30-day cookie). If the secret isn't set the site returns 503, so it never opens by accident. `functions/api/tmdb` proxies TMDB with your token, `functions/api/ai.ts` serves Workers AI, and `functions/api/gemini.ts` proxies Gemini with the optional `GEMINI_API_KEY` secret (set it like the others, then pick "Google Gemini (hosted key)" in Settings; only the owner profile can use it). `functions/api/profiles` handles profiles and PINs.

**Profiles:** with `STORE` bound, the first visit after this update asks you to create your profile (name, avatar, PIN). It keeps your existing library. Add family members from your avatar menu → Manage profiles. Anyone can change their own name and avatar under avatar menu → Edit profile. A forgotten PIN: the owner sets a new one under Manage profiles → Reset a PIN; the profile keeps its library. If the owner is locked out of their own profile, wait out the 15-minute lockout; the owner's sign-in lasts 30 days per browser. Without `PROFILE_SECRET` the app stays on a "Couldn't reach profiles" screen.

The production build hides key fields in Settings: TMDB goes through the proxy and AI is limited to Workers AI and local models. Free-tier limits (100k function requests, 10k Workers AI neurons and 1,000 KV writes a day; the default model, IBM Granite 4.0 H Micro, costs a few neurons per re-rank) just fail requests when hit; there is no billing. If Cloudflare retires the model saved in Settings → Model, clear the field to fall back to the default.

### Push notifications (optional)

Notifications on the day a new season premieres (any library show) or a new episode airs (any running library show, unless your progress shows you've watched it). Needs `STORE`. Free tier is enough.

1. `npm run vapid` prints a key pair. Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (your site URL, e.g. `https://watchcue.pages.dev`) to the Pages project's secrets, then redeploy.
2. `cp workers/wrangler.example.toml workers/wrangler.toml`, paste the same KV id, set `VAPID_SUBJECT`, `TZ` and the cron times (UTC) to taste.
3. `npx wrangler secret put TMDB_READ_TOKEN -c workers/wrangler.toml`, and the same for `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Then `npm run deploy:notify`.
4. On your phone: iPhone needs iOS 16.4+ and the site added to the Home Screen (Share → Add to Home Screen; re-add it if the icon is older than this feature). Open it from there, then Settings → *Notifications* → *Turn on notifications*. A test notification arrives right away.

The Worker runs a few times each morning because the free plan allows 50 outside requests per run; each run checks the next ~40 still-running shows. Ended shows (end year before last year, or TMDB says Ended/Canceled) are skipped for good.

## Docs

- [Architecture](docs/ARCHITECTURE.md): how the code is laid out and how data flows.
- [Changelog](CHANGELOG.md): what changed and when.
- [Security policy](SECURITY.md) and [Privacy policy](PRIVACY.md).

## Tests

```bash
npm test
```

Covers recommendations, filters, CSV parsing, library merging, new-season logic, saved-value shapes and the session cookie. `npm run build` also type-checks `functions/`.

## Credits

This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability from [JustWatch](https://www.justwatch.com), via TMDB. Show data also from [TVmaze](https://www.tvmaze.com) (CC BY-SA). Not affiliated with IMDb.

MIT licensed.
