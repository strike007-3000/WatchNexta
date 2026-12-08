# Privacy Policy

_Last updated: 8 December 2026_

WatchNexta is an open-source app that runs in your browser. It has no accounts, no analytics, no ads and no tracking cookies.

## What stays on your device

Everything you import or create is stored in your browser's **IndexedDB** (older versions used localStorage and are moved over automatically). That includes your library (from IMDb CSV files), Up next list, dismissed picks, cached season dates for your shows, cached status and streaming services for recommended shows, your chosen streaming services, region, TMDB token and AI settings or keys. CSV files are parsed in the browser and never uploaded.

**Self-hosted sync (optional).** If whoever runs the site binds a Cloudflare KV namespace (`STORE`), your library, Up next, dismissed picks and season data are also saved there, behind the site passphrase, so they're shared across your devices. Each family profile's data is kept separately, and only that profile (signed in with its PIN) can read it. KV also stores each profile's name, avatar seed and a salted hash of its PIN; the PIN itself is never stored. Settings, tokens and AI keys never leave the browser. Clear my library also removes the server copy.

**Settings → Clear my library** removes your imported library. To delete everything, including keys and saved picks, clear this site's data in your browser.

## What is sent to third parties, and when

| Service | Sent | When |
|---|---|---|
| [TMDB](https://www.themoviedb.org/privacy-policy) | Show titles or IDs, your region; your token if you entered one | Importing, adding shows, opening details, loading recommendations, and a once-a-day season check per show while the app is open |
| [TVmaze](https://www.tvmaze.com/site/privacy) | Show titles or IMDb IDs | Fallback when TMDB isn't set up |
| TMDB / TVmaze image servers | Standard image requests | Showing posters and backdrops |
| [YouTube (privacy-enhanced mode)](https://policies.google.com/privacy) | Video ID | Only when you press **Play trailer** |
| AI provider you choose (Gemini direct or via `/api/gemini`, Anthropic, OpenAI, OpenRouter, Cloudflare Workers AI) | Your library titles and ratings, your request text, and candidate titles | Only when you press **Re-rank** with AI turned on |
| Local AI (Ollama, LM Studio) | Same as above | Stays on your machine |
| Apple, Google, Mozilla or Microsoft push service (whichever your browser uses) | An encrypted notification (they can't read it), and when it was sent | Only if you turn on notifications: a test right away, then on days something you follow airs |
| [DiceBear](https://www.dicebear.com/legal/privacy-policy/) | A random avatar seed (never your name) | Showing profile avatars |

Each service handles that data under its own privacy policy. Your IP address and browser details reach any service your browser contacts.

## Hosted copies

If WatchNexta is deployed to Cloudflare Pages, TMDB and Workers AI requests pass through Cloudflare Pages Functions. Cloudflare may log requests under [its privacy policy](https://www.cloudflare.com/privacypolicy/). The functions store nothing, except `/api/store` and `/api/profiles` when the optional `STORE` KV namespace is bound: they keep your library, Up next, dismissed picks, season data, last-visit date and profiles (names, avatar seeds, salted PIN hashes) in that site owner's Cloudflare account. A passphrase cookie (`wc_pass`) is set after you enter the site passphrase; it holds only the sign-in time and a signature, and is used for nothing else. With `STORE` bound, failed sign-ins are counted per IP address for 15 minutes to slow guessing. Once you open a profile, a second cookie (`wc_prof`, 30 days) holds only that profile's id, the time and a signature, so the server knows whose data to load. If you turn on notifications, KV also keeps that profile's push subscription for each device (a push-service address and keys, no name or contact details) and the notify Worker's list of what it sent today; *Turn off* removes the device. The notify Worker reads your library from KV and asks TMDB about your shows each morning. Wrong PINs are counted per profile for 15 minutes (`pinfail:<id>` in KV), then the count expires.

`npm run deploy` leaves `library.json` out of the deployed site. A deployment that bundles one anyway makes that library visible to anyone who can pass the passphrase, or to everyone if the project fails open.

## Children

WatchNexta isn't aimed at children and collects nothing about anyone.

## Changes

Changes to this policy are recorded in [CHANGELOG.md](CHANGELOG.md).

## Contact

Open an issue on the GitHub repository. For security matters, see [SECURITY.md](SECURITY.md).
