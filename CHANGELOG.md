# Changelog

All notable changes to WatchNexta. Newest first.

## 2026-12-18

### Changed
- Shared `Btn` buttons now default to `type="button"` (callers can still override), so they can't submit a surrounding form by accident.
- Poster cards (Library grid, Continue watching) transition only `translate`, `scale` and `box-shadow` instead of `transition-all`.
- Search placeholders end with an ellipsis ("Find a title…", "Search by title…").

### Added
- *Continue watching*: a strip of poster cards above the Library filters collects the shows you're partway through — where you are ("S2 E5 · 1 behind", "S3 E2 · 6 left") and a one-tap *Watched* button that steps your progress through the same undo toast as the sheet. Only shows with something to watch now appear: a backlog, or a next episode — or a queued season's premiere — that has already aired, most overdue first, then by title, capped at 12. Caught-up shows are left out — including ones sitting at an episode that hasn't aired yet, which *This week* on the On air tab covers — as are 👎, ended and untracked shows; the strip hides itself when there's nothing in flight. New: `src/lib/continue.ts` (with tests) and `src/components/ContinueRow.tsx`; the sheet's `track` in `App` is now `trackShow`, so both share one undo path.

## 2026-12-08

### Fixed
- Hosted Workers AI failed with an HTML 500: Cloudflare retired `@cf/meta/llama-3.1-8b-instruct-fp8` on 2026-11-20. The default is now `@cf/ibm-granite/granite-4.0-h-micro` (about a third of Llama 3.2 3B's cost per re-rank, and steadier JSON in testing), and `/api/ai` returns the Workers AI error message (502) instead of crashing.
- AI re-rank showed a show twice when the model listed its id twice; repeats are now dropped.
- *This week* on the On air tab stayed empty for up to a day on devices whose season data was checked before the update; shows saved without next-episode data are now re-checked on the next app open.

### Added
- Push notifications on your phone: Settings → *Notifications* → *Turn on notifications* sends a test right away, then each morning you get one notification for a new season of any library show premiering today, or a new episode of any library show (shows count as caught up unless your progress says you've watched it). Ended shows are skipped: by TMDB status, an end year before last year, or once TMDB reports them ended. A push that fails for a moment is retried on the next morning run, and households with many devices are served across runs. Notifications are per profile: each profile on a shared phone turns them on and off for itself. On iPhone, add the site to the Home Screen first. A separate Cloudflare Worker (`workers/notify.ts`, Cron Trigger) does the daily check; the site now has a web app manifest and a notification-only service worker (`public/sw.js`). New: `functions/api/push.ts`, `npm run vapid`, `npm run deploy:notify`, secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- The *New seasons* tab is now *On air* (also in the phone nav, which said *New*), with the heading *What's new*; its URL stays `#/seasons`. It gains a *This week* list of upcoming episodes (next 7 days) for shows you're on, e.g. "S1 E8 · Thu 10 Dec · Apple TV". The daily season check now also saves each show's next episode.

### Changed
- The New seasons skip rule (👎, marked, progress started) is shared with notifications (`seasonHidden` in `src/lib/seasons.ts`).

## 2026-12-07

### Changed
- *Up next* is now *Watchlist* (tab, buttons, toasts); the New tab is named *New seasons* everywhere (*New* in the phone nav). *Dropped / not for me* is now *Not for me*, with what it does shown before you press it. Pick reasons read "Because you watched X and Y".
- Your own rating and progress use one fixed amber (`--color-mine`); the poster-driven accent stays for tabs, main actions, focus and ambience.
- Library filters start collapsed; genres show the top 8 with *+N more*. The sort control uses the shared chip style.
- Show sheet: opens faster (0.35s), solid close button, genres as plain text, rating scale is one joined bar, *More like this* only lists shows sharing a genre, and the "Streaming info isn't available" message has *Try again*.
- Settings icon is now a gear; Settings lists keyboard shortcuts (desktop). Eyebrow labels are 12px; the library subtitle has more contrast.
- Show sheet reads first, logs second: Progress is one summary line ("S5 · E2 of 8 · 6 left this season") with the next-episode button and an *Edit* toggle for the season stepper and episode grid; *Loved it / Dropped* and *Your rating* moved below the overview.
- Progress keeps each season's episode count when TMDB is unreachable, and the long-season slider stops at the last aired episode.
- Every progress change shows an undo toast. Toasts now appear inside an open sheet, so *Undo* can be clicked there (an open sheet blocks clicks outside it).
- Assumed progress (never confirmed) is shown in white, not your colour, with *That's right* to confirm it.
- One consistent look for controls across the app: shared button, toggle-chip, input/select and link styles (44px tall). Toggles and filters that are on are now white everywhere (votes, genres, rating histogram, decade range); amber is kept for the current tab, the main action and your own rating and progress.
- Your rating shows as a whole number everywhere; ratings bars are slimmer; *Your rating* and *Progress* use the same section headings as the rest of the sheet.
- Progress: season is now a ‹ S2 › stepper and episodes are a grid of numbered cells you tap (same look as the rating scale; episodes not aired yet are greyed out; seasons over 30 episodes use a slider); the panel is no longer boxed. Shows in the New tab assume you've watched up to the season before the new one, not everything aired. Settings → *My services* hides store add-ons ("… Amazon Channel", "… with Ads") behind a *+N add-on channels* toggle unless you picked one. The New-season *I've watched* button is gone (Progress covers it); upcoming seasons still have *Skip*.

### Added
- Progress tracking: a *Progress* panel in each library show's sheet records the season and episode you're on (*Watched E6*, *Finished season*, a back button, and season/episode pickers). Shows you haven't tracked count as watched up to the newest aired episode. Finishing a season moves straight to the next one if it has aired. With TMDB it shows episodes left, and says when you're caught up and when the next episode airs. Library tiles show `S2 E5` and a thin progress bar. Starting or passing a season hides it from New seasons.

## 2026-11-30

### Changed

- Detail sheet slides in over 0.65 s on a gentle-start curve instead of shooting in. Poster hover and the ambient background are restored to their previous look (coloured glow, image zoom, spring grid entrance).
- Smoother poster hover and detail sheet: the background poster only fades (no scale animation, 0.6 s), tiles animate transform only, and the sheet slides in on a 0.45 s ease instead of a stiff spring, without backdrop blur.
- UI polish: quieter poster hover (no coloured glow, no image zoom), softer ambient wash, sentence-case eyebrow labels, no trailing periods on headlines, static loading dot, tween instead of spring for the poster grid entrance, font sizes on the type scale.

## 2026-11-29

### Added
- Rate any library show: a show's sheet has a *Your rating* bar of ten segments that fill up to your rating (tap one, or use the arrow keys) and *Clear rating*, so imported, starter and hand-added shows can all be rated or unrated. Re-importing an IMDb CSV that has a rating for the show still replaces it.
- Library sort *Recently added*: shows you add by hand now remember when (`addedAt`, date and time), newest first. Imported shows have no date and follow, in their usual order.
- Edit profile: everyone can change their own name and avatar from the avatar menu → Edit profile (`POST /api/profiles/me`). The PIN, library and settings stay as they are.

### Changed
- Add a show: tapping a result now expands a preview with a larger poster, synopsis and country; the Add button is a bigger, separate one-tap button. Rows show country next to the year, and "Unaired" instead of a dash.
- Server sync now batches changes for 60 s (was 10 s) and retries every 60 s, so bulk-adding shows stays under KV's 1,000 free writes a day. Changes still upload straight away when the tab is hidden.

### Fixed
- Profile changes no longer overwrite each other: creating a profile, resetting a PIN and editing a profile re-read the profile list just before saving, so one can't put back a stale list and undo another made a moment earlier.

## 2026-11-28

### Changed
- New logo and favicon: two play arrows on a dark tile, the front one amber (*up next*). The header uses it in place of the pulsing dot, with the front arrow taking the focused show's accent. `public/logo.svg` and `public/logo-light.svg` are full lockups for dark and light backgrounds, and the README shows the right one for your theme.
- Each view sets its own page title (e.g. *Settings · Library · WatchNexta*), and a *Skip to content* link appears on the first Tab.
- The decade slider announces decades (*1990s*) instead of positions.
- Clearer wording: the drop zone says it takes an IMDb CSV or a WatchNexta export; *dismissed picks* is now *Not for me picks* everywhere; AI, connection and profile errors say what failed and what to do; the live site no longer suggests adding a TMDB token it has no field for.
- Faster loads: the blurred background uses a 300px image instead of 1280px, Import / Add a show / Settings load on first use, hashed build files are cached for a year, the TMDB image host is preconnected and the headline font is preloaded.
- The profile menu uses the browser's native `focusgroup` where available (roles and arrow keys come from the browser), with the app's own keys elsewhere.
- The 28px corner radius is a design token (`rounded-card`).
- Sheets are native modal dialogs: the browser handles focus, Esc and the back gesture, and the page no longer jumps sideways when one opens.
- Every sheet is in the URL now: picks (`#/foryou/~rec:<id>`), Settings, Import, Add a show and Manage profiles reopen on refresh and close on Back.
- The profile menu stays anchored under the avatar (CSS anchor positioning, with a script fallback that also follows resizes); clicking it no longer pulls focus into the menu, keyboard opening still does.
- Loved it / Dropped use drawn thumb icons instead of emoji.
- Filters start open only on desktop screens tall enough to still show posters below them.
- The undo toast stays while hovered or focused and otherwise lasts 8 s.
- The loading indicator waits 300 ms, so fast loads don't flash it.
- A show sheet says when its full details (trailer, status, seasons) failed to load and offers *Try again*.
- The tab and any open library show are in the URL (`#/library/<id>`), so refresh, Back and links work; Back closes an open sheet.
- Streaming country is a list of countries instead of a two-letter text box.
- Filters start open on desktop; the duplicate *Reset all* link is gone (the × clears all).
- The profile menu is a native popover with arrow-key, Home/End and Escape support, and focus returns to the avatar button.
- Focus rings, selections and the import drop zone use the focused show's accent colour.

### Fixed
- Reduced-motion now covers the app's spring animations (sheets, cards, posters, background), not only CSS ones, and keeps short fades instead of cutting all feedback.
- Smoother scrolling on phones: the blurred background waits for focus to settle, the grain layer is desktop-only, tile badges no longer blur, and big libraries skip per-tile layout animation and render off-screen tiles lazily.
- Posters load a size that fits the tile; the first row and the open show's backdrop load first.
- A loading indicator replaces the blank screen while profiles and the library load.
- Undo for *Remove from Up next* and for marking a season watched or skipped; *Bring back dismissed picks* says how many came back; *Clear my library* asks for a second tap instead of a browser popup.
- *Test connection* and *Re-match shows* can't be pressed twice while running; a failed streaming lookup offers *Try again* instead of saying it isn't streaming.
- The import drop zone shows keyboard focus, each avatar choice has its own label, and small labels, badges, the genre All/Any toggle and the Firefox decade handles are bigger.
- The For you deck keeps its buttons above the bottom nav on short phones, and the bottom nav drops counts on very narrow screens.
- The logo dot pulses three times instead of forever; the exported file's temporary URL is released.
- Rematching shows with TMDB keeps a 👍/👎 or rating you changed while it ran.
- *On my services* no longer hides library shows or Up next picks whose services aren't known for your country yet (e.g. after changing country), and matches your service even when TMDB lists it after the first six.
- Coming later cards can be skipped from their sheet, and the New seasons tab rolls over at midnight in a tab left open (including the "While you were away" group and the daily season check).
- Screen readers no longer announce the hidden "Up next" / "Not for me" swipe labels.

### Fixed
- Synced and imported data is checked record by record (every field the app reads, nested providers, recommendations and seasons), so one malformed show can no longer crash a profile on every device.
- Dropping JSON exports and IMDb CSVs together imports both; several JSON exports no longer create duplicate shows.
- Save and Not for me in a For you show's details can now be undone, and undoing a swipe from an earlier batch no longer makes the current batch's saved count go negative.
- A burst of wrong PINs or passphrases no longer errors when KV rate-limits the failure counter.

### Removed
- Unused exports on `useDesktop` and `toCandidate`; the UI now reuses the server's `PublicProfile` type.
- `CLAUDE.md` is no longer tracked (now in `.gitignore`); it stays as a local file.

### Security
- Profile cookies are signed with a new `PROFILE_SECRET` instead of the site passphrase, so knowing the passphrase no longer lets someone open another profile without its PIN. Set `PROFILE_SECRET` in Infisical; everyone re-enters their PIN once.
- The app stays locked behind a retry screen when the profile service times out or KV fails, instead of opening single-user with the owner's cached library. Corrupt or unreadable `profiles` data now fails closed.

### Fixed
- Sync writes are bound to the profile that made them: after switching profile in another tab, a queued write no longer lands in the wrong profile.
- A failed sync no longer overwrites a newer queued edit, and edits made after a failed startup sync are kept and uploaded instead of being replaced on reload.
- A browser whose first sync read fails no longer uploads empty defaults over the server copy.
- `Ctrl`/`Cmd+Z` keeps its normal behaviour in For you; only plain `Z` undoes a swipe.

### Added
- Owner can reset any profile's forgotten PIN (avatar menu → Manage profiles → Reset a PIN). The profile keeps its id and library.

### Changed
- Renamed the app from WatchCue to WatchNexta (title, header, docs, export file name `watchnexta-library.json`). Storage names, cookies and the Cloudflare project keep `watchcue`, so no data is lost and nobody is signed out.

### Added
- GitHub Actions CI (`.github/workflows/ci.yml`) runs `npm run build` and `npm test` on every PR and push to `main`.
- TMDB logo (official, `public/tmdb-logo.svg`) in the Settings credits, linking to themoviedb.org.
- JustWatch credit in the README (streaming availability comes from JustWatch via TMDB).
- Privacy policy now covers the profile cookie (`wc_prof`) and per-profile wrong-PIN counting.
- Family profiles (needs the `STORE` KV binding): after the site passphrase, pick who's watching and enter that profile's 4–6 digit PIN. The first profile is the owner and keeps the existing data; only the owner can add profiles (up to 8). Each profile has its own library, Up next, votes, seasons and settings; nothing is shared. The header shows your DiceBear avatar (pick a style: Sketch, Peeps, Lorelei, Blobs or Pixel; only CC0 styles that need no credit) and name, with Settings, Add profile (owner) and Change profile.
- 👍 Loved it / 👎 Dropped on each library show. 👍 counts double for recommendations; 👎 pushes its picks down and stops new-season alerts for it. Kept when you re-import.
- Show status and season count (e.g. "Ended · 2 seasons") in the detail sheet and on swipe cards.
- Undo for swipes in For you: the Undo button or `Z` brings back your last few saves or skips.
- My services: pick your streaming services in Settings, then use "On my services" in Library, For you and Up next.
- "More like this" strip in a library show's detail sheet, from TMDB recommendations already stored with the show.
- "Coming later" on the New tab: confirmed premieres more than two weeks out.
- Country picker in each show's sheet: see its streaming services in any country, plus where your own services carry it (e.g. "Netflix in Belgium, France"). Data from JustWatch via TMDB, credited in the sheet and Settings.
- One-tap mood chips (Short & finished, Light & funny, Dark thriller, Hidden gem) for AI re-rank.

### Changed
- Hosted Workers AI now defaults to `@cf/meta/llama-3.1-8b-instruct-fp8` (about 10× cheaper per re-rank than Llama 3.3 70B) so several profiles fit the free daily allowance.
- The hosted Gemini key (`/api/gemini`) works only for the owner profile.
- Synced changes are uploaded after 10 s instead of 1.5 s (and immediately when the tab is hidden), to stay well under KV's 1,000 free writes a day.

### Security
- Profile PINs are stored only as salted PBKDF2 hashes; 5 wrong PINs lock a profile for 15 minutes. `/api/store` reads the profile from a signed `HttpOnly` cookie (`wc_prof`), so one profile can't read another's data.
- CSP allows avatar images from `api.dicebear.com`.

### Fixed
- Saved values with the wrong shape are rejected by the server and ignored by the browser instead of crashing every synced device.
- Streaming services are tagged with their country and refetched when it differs or the saved list is empty.
- Sheets trap keyboard focus and make the page behind inert; background swipe cards are hidden from screen readers.
- Startup and TMDB requests time out (8 s / 15 s) instead of waiting forever.
- The poster grid rebuilds its touch observer only when its cards change.
- `npm run ingest` refetches cached responses older than 7 days (`REFRESH=1` ignores the cache).
- Sync no longer drops edits: server writes are debounced and retried, and unsynced local changes win on reload.
- Clearing the library on one device no longer gets undone by another device re-uploading its copy.
- Re-match, Add show, Watched it and Undo edit the current library, so a slow request can't overwrite newer changes or restore a cleared library.
- Importing a CSV adds to your library instead of replacing it; the Import panel also restores a WatchCue JSON export.
- New seasons tracks every dated season, so an upcoming season no longer hides an earlier one from *While you were away*, and a tab left open re-checks when you return.
- The For you card keeps a 22rem minimum height on short phone screens.
- AI settings now say that your ratings and typed request are sent too.
- Changing Streaming country now shows that country's services for library shows, not the ones saved at import.
- An AI re-rank now deals a fresh For you batch, so picks ranked outside the first 10 cards actually appear.
- "Watched it: add to library" saves the full TMDB details (IMDb link, trailer, recommendations), and adding a show you already own replaces it instead of duplicating it and clears it from Up next.
- Merging several IMDb CSVs no longer wipes a show's title or genres when a later file leaves them blank.
- The decade slider no longer sticks when both handles meet, or flips when a selected decade leaves the library.
- Arrow keys no longer swipe For you cards while a drawer is open (e.g. while a trailer plays).
- AI replies with bracketed notes around the JSON list no longer fail with a raw syntax error.
- Add show ignores search results that arrive after the query has changed.
- The library headline no longer reads "Mostly ." when no show has genres.
- The dev TMDB proxy returns 502 instead of crashing Vite when offline.
- Mobile polish: sort chips, the logo link, header buttons and the sheet close button are now 44px touch targets; form fields are 16px on phones so iOS Safari no longer zooms in on tap; the icon-only Add and Import header buttons now have screen-reader labels; For you card text sits on a stronger scrim so it stays legible over poster title art, and detail-sheet ratings always show one decimal (9.0, not 9).
- Local model servers on any port (e.g. oMLX on 8008) now work: the CSP allows `http://localhost:*` instead of only Ollama and LM Studio ports.
- The hosted Gemini proxy retries once with `gemini-3.5-flash-lite` when the chosen model is overloaded (503) or rate-limited (429).
- AI replies no longer include `<thought>`/`<think>` reasoning blocks (seen with Gemma 4), which broke the connection test text and could break re-ranking.

### Removed
- Unused `tmdbClient` `base` option, `.no-scrollbar` styles and the filter re-exports from `TasteDNA`.

### Security
- Session cookie is signed and expires server-side after 30 days; existing sessions must sign in once more.
- 10 wrong passphrases per IP per 15 minutes lock that IP out (when `STORE` is bound).
- Anti-framing headers on every response.
- Workers AI route accepts only known text-model families; AI routes reject bodies over 50 kB before parsing.
- Switching AI provider clears the saved API key, so it can't be sent to a different provider.
- `npm run deploy` drops `library.json` from the upload; README and SECURITY.md cover setting Pages Functions to fail closed.
- Wrangler is pinned as a dev dependency, and `npm run build` type-checks `functions/`.
- `/api/ai` only accepts Workers AI text model ids (`@cf/...`, `@hf/...`); `/api/ai` and `/api/gemini` return 400 instead of 500 on malformed JSON.

### Added
- New seasons tab: season 2+ premieres within ±14 days for shows that are running or ended in the past year, with air date and streaming service, checked against TMDB once a day per show. Each can be hidden until its next season.
- Optional server copy of your library in Cloudflare KV (`STORE` binding, behind the passphrase), shared across devices. Settings stay in the browser.
- *While you were away* in the New seasons tab: seasons that aired since your last visit, even if that was more than 14 days ago.
- Settings → *Re-match shows missing TMDB data* finds TMDB ids for shows imported via TVmaze. Always shown when TMDB is available.
- *I've watched S2* (or *Skip S3* for upcoming seasons) at the top of a show's detail sheet removes it from New seasons until its next season.
- For you deck: cards behind the top one fan out, a poster strip (desktop) or dots (mobile) show progress through the batch, and clicking an upcoming poster jumps to it. Respects reduced-motion settings.
- Hosted Gemini provider: `functions/api/gemini.ts` proxies Gemini with the `GEMINI_API_KEY` Pages secret, so the key never reaches the browser. Pick "Google Gemini (hosted key)" in Settings.
- The hosted Gemini proxy also accepts Gemma models (`gemma-*`), e.g. `gemma-4-31b-it`.
- Cloudflare Pages deployment: `npm run deploy`, Infisical → Cloudflare Pages secret sync steps in the README.
- Passphrase gate for the deployed site (`functions/_middleware.ts`, `SITE_PASSPHRASE` secret).

### Changed
- `wrangler.toml` is now gitignored; `wrangler.example.toml` is the template, so KV ids stay out of git.
- Browser storage moved from localStorage to IndexedDB, removing the ~1,500-show limit. Existing data is moved over on first load. A failed save now shows an alert instead of only a console warning.
- Library filter logic (`pass`, `bucket`, `Filters`) moved from `TasteDNA.tsx` to `src/lib/filters.ts` so tests can cover it; new tests cover filters, AI reply parsing and multi-CSV merges.
- Production builds hide the TMDB token field and key-based AI providers in Settings.

### Security
- `stripTags` now repeats tag removal until nothing changes, closing the remaining CodeQL alert.
- Fixed incomplete HTML tag stripping in TVmaze summaries (CodeQL "incomplete multi-character sanitization"). Both call sites now use `stripTags` in `src/lib/enrich.ts`.

### Docs
- Added `docs/ARCHITECTURE.md`, this changelog, and a docs section in the README.
- Added `SECURITY.md` (private vulnerability reporting) and `PRIVACY.md` (what stays local and what goes to which service).

### Security
- `main` is protected by a ruleset: PRs required, CI must pass, no force pushes or deletion. Secret scanning with push protection, Dependabot and private vulnerability reporting are on; the Actions token is read-only by default.

## 2026-11-27

### Added
- Genre match **All / Any** toggle in Taste DNA.
- Collapsible Taste DNA: a one-line summary bar with an active-filter count and a clear button.
- **Tonight's 10**: the For you deck is dealt in batches of 10 with "3 / 10" progress, an end card and "Deal 10 more".
- Match percentage on each recommendation card.
- Undo toast after removing a show from the library.
- Poster tiles show the title while the image loads.

### Changed
- Stronger ambient backdrop: brighter image, gradient fades to ink lower down.
- One headline size across all tabs; a smaller library hero so posters appear in the first viewport.
- "Remove from library" moved to the bottom of the detail sheet.
- The mobile For you deck now fits above the bottom nav.
- The For you nav tab no longer shows a recommendation count.
- Bigger All/Any buttons; small labels raised from 10px to 11px.

### Initial
- IMDb CSV import, Taste DNA filters, poster library, TMDB recommendations deck, Up next, detail sheet, optional AI re-rank, Cloudflare Pages Functions.
