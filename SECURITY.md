# Security Policy

## Supported versions

Only the latest commit on `main` is supported. There are no release branches.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Don't open a public issue.

Include what's affected, steps to reproduce, and the impact you expect. You should get a reply within 7 days. Once a fix is ready we'll agree on a disclosure date with you.

## How WatchNexta is built to stay safe

- **No server-side user data.** Libraries, saved picks and settings live in the browser's IndexedDB. Nothing is stored server-side unless the deployer binds the optional `STORE` KV namespace; then library data (never settings or keys) is stored there behind the passphrase gate. `functions/api/store` accepts only a fixed list of keys, JSON bodies of the right shape for each key (`src/lib/shape.ts`, every field the app reads, nested records included) and values up to 20 MB; the browser re-checks shapes before using them and on JSON import.
- **Secrets stay out of the repo.** `TMDB_READ_TOKEN` lives in the environment (or Infisical) and is used only by the `functions/api/tmdb` proxy; `GEMINI_API_KEY` likewise is used only by `functions/api/gemini.ts`. `VAPID_PRIVATE_KEY` signs push requests and lives only in the Pages and notify Worker secrets. `PROFILE_SECRET` signs profile cookies and never leaves the Functions. `.env`, `data/`, `public/library.json` and `.cache/` are gitignored.
- **User-supplied keys (local dev only).** TMDB tokens and AI API keys entered in Settings are stored in IndexedDB on that device and sent only to the matching provider.
- **Content Security Policy.** `public/_headers` limits scripts to the site itself, images to TMDB, TVmaze and DiceBear (avatars), and network calls to the listed APIs plus `http://localhost:*` (any port, so local model servers like Ollama, LM Studio or oMLX work), and sets `nosniff` and a strict referrer policy. Hashed build files under `/assets/*` are cached for a year as `private, immutable`: `private` so no shared cache can hand out files that sit behind the passphrase.
- **Family profiles.** With `STORE` bound, each profile has a 4–6 digit PIN, stored as a salted PBKDF2 hash. Five wrong PINs lock that profile for 15 minutes. A signed `HttpOnly`, `Secure`, `SameSite=Strict` cookie (`wc_prof`, 30 days, signed with its own `PROFILE_SECRET`, so knowing the site passphrase is not enough to forge one) tells `/api/store` which profile's keys to use; the profile is never taken from the URL. `/api/gemini` answers only the owner profile. If the profile service fails, the app stays locked rather than falling back to single-user mode, and only the owner can reset a forgotten PIN. A PIN keeps family members out of each other's lists; it is not strong authentication, and the site passphrase remains the real gate.
- **No HTML injection.** Third-party text (TMDB, TVmaze, AI replies) is rendered as React text, never as raw HTML. TVmaze summaries go through `stripTags`.
- **Code scanning.** GitHub CodeQL runs on `main`.
- **Repository protection.** `main` accepts changes only through pull requests that pass CI (`.github/workflows/ci.yml`); force pushes and deletion are blocked. Secret scanning push protection and Dependabot security updates are on, and the Actions token is read-only by default.

## Deployment

The deployed site is gated by `functions/_middleware.ts`: every page, asset (including `library.json`) and API route needs the `SITE_PASSPHRASE` secret, remembered in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie signed with the passphrase and rejected by the server after 30 days. With `STORE` bound, 10 wrong passphrases from one IP lock it out for 15 minutes. Every response forbids framing (`X-Frame-Options: DENY`, `frame-ancestors 'none'`). The AI routes reject bodies over 50 kB and, for Workers AI, models outside known text-model families; there is no per-user rate limit, so the free-tier daily caps are the backstop. Without the secret the site returns 503. Secrets live in Infisical and sync to Cloudflare Pages; the production build has no key fields. Rotate the passphrase to sign everyone out of the site; rotate `PROFILE_SECRET` to sign everyone out of their profile. Set the Pages project's Functions request limit to **fail closed**: if it fails open, static files are served without the passphrase once the free quota runs out. `npm run deploy` also leaves `library.json` out of the upload. For stronger protection use [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/).

**Push notifications.** `/api/push` sits behind the passphrase and profile cookie and stores subscriptions under the signed-in profile only. It accepts only `https` endpoints on Apple, Google, Mozilla and Microsoft push hosts, because the notify Worker POSTs to whatever is stored. Payloads are encrypted for the device (RFC 8291). `public/sw.js` is served `Cache-Control: no-cache` so a fixed worker reaches phones quickly.

## Known limits

- Switching AI provider clears the saved API key, so one provider's key is never sent to another.
- IndexedDB can be read by any script running on the same origin, so keys entered in Settings are only as safe as the device and browser.
- The AI re-rank sends your show titles and ratings to whichever provider you choose (see [PRIVACY.md](PRIVACY.md)).
