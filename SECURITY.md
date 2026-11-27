# Security Policy

## Supported versions

Only the latest commit on `main` is supported. There are no release branches.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Don't open a public issue.

Include what's affected, steps to reproduce, and the impact you expect. You should get a reply within 7 days. Once a fix is ready we'll agree on a disclosure date with you.

## How WatchCue is built to stay safe

- **No server-side user data.** Libraries, saved picks and settings live in the browser's localStorage. Nothing is stored server-side.
- **Secrets stay out of the repo.** `TMDB_READ_TOKEN` lives in the environment (or Infisical) and is used only by the `functions/api/tmdb` proxy. `.env`, `data/`, `public/library.json` and `.cache/` are gitignored.
- **User-supplied keys.** TMDB tokens and AI API keys entered in Settings are stored in localStorage on that device and sent only to the matching provider.
- **Content Security Policy.** `public/_headers` limits scripts to the site itself and network calls to the listed APIs, and sets `nosniff` and a strict referrer policy.
- **No HTML injection.** Third-party text (TMDB, TVmaze, AI replies) is rendered as React text, never as raw HTML. TVmaze summaries go through `stripTags`.
- **Code scanning.** GitHub CodeQL runs on `main`.

## Deployment advice

A deployed site that bundles your `library.json` exposes that library and your Workers AI allowance to anyone with the URL. Put it behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) to keep it private.

## Known limits

- localStorage can be read by any script running on the same origin, so keys entered in Settings are only as safe as the device and browser.
- The AI re-rank sends your show titles and ratings to whichever provider you choose (see [PRIVACY.md](PRIVACY.md)).
