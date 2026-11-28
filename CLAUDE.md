# WatchNexta

See `docs/ARCHITECTURE.md` for layout, data flow and design rules.

## Keep docs current

Every change that adds, removes or alters behaviour, setup, scripts, env vars, storage keys or file layout must update the docs in the same commit:

- `CHANGELOG.md`: add an entry under today's date (Added / Changed / Fixed / Security / Removed).
- `README.md`: update it if features, setup, commands or deployment change.
- `docs/ARCHITECTURE.md`: update it if files, data flow, persistence keys or design rules change.
- `PRIVACY.md` / `SECURITY.md`: update them if any data starts going to a new service, storage changes, or `public/_headers` changes.

Before finishing, run `npm run build` and `npm test`.

## Never commit

`data/`, `public/library.json`, `.env`, `.cache/`, `wrangler.toml` (holds the KV id; commit `wrangler.example.toml` instead).
