# Changelog

All notable changes to WatchCue. Newest first.

## 2026-11-28

### Fixed
- Mobile polish: sort chips, the logo link, header buttons and the sheet close button are now 44px touch targets; form fields are 16px on phones so iOS Safari no longer zooms in on tap; the icon-only Add and Import header buttons now have screen-reader labels; For you card text sits on a stronger scrim so it stays legible over poster title art, and detail-sheet ratings always show one decimal (9.0, not 9).
- Local model servers on any port (e.g. oMLX on 8008) now work: the CSP allows `http://localhost:*` instead of only Ollama and LM Studio ports.
- The hosted Gemini proxy retries once with `gemini-3.5-flash-lite` when the chosen model is overloaded (503) or rate-limited (429).
- AI replies no longer include `<thought>`/`<think>` reasoning blocks (seen with Gemma 4), which broke the connection test text and could break re-ranking.

### Added
- For you deck: cards behind the top one fan out, a poster strip (desktop) or dots (mobile) show progress through the batch, and clicking an upcoming poster jumps to it. Respects reduced-motion settings.
- Hosted Gemini provider: `functions/api/gemini.ts` proxies Gemini with the `GEMINI_API_KEY` Pages secret, so the key never reaches the browser. Pick "Google Gemini (hosted key)" in Settings.
- The hosted Gemini proxy also accepts Gemma models (`gemma-*`), e.g. `gemma-4-31b-it`.
- Cloudflare Pages deployment: `npm run deploy`, Infisical → Cloudflare Pages secret sync steps in the README.
- Passphrase gate for the deployed site (`functions/_middleware.ts`, `SITE_PASSPHRASE` secret).

### Changed
- Production builds hide the TMDB token field and key-based AI providers in Settings.

### Security
- `stripTags` now repeats tag removal until nothing changes, closing the remaining CodeQL alert.
- Fixed incomplete HTML tag stripping in TVmaze summaries (CodeQL "incomplete multi-character sanitization"). Both call sites now use `stripTags` in `src/lib/enrich.ts`.

### Docs
- Added `docs/ARCHITECTURE.md`, this changelog, and a docs section in the README.
- Added `SECURITY.md` (private vulnerability reporting) and `PRIVACY.md` (what stays local and what goes to which service).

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
