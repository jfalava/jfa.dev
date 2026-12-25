# Standard

The repo follows [`@jfalava/ts-standard`](https://github.com/jfalava/ts-standard); `bun run standard:check` checks it.

| Command          | What it does                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `bun run check`  | Read-only gate: every package's lint, format check, typecheck, tests and its `*:check` scripts, then the standard. |
| `bun run fix`    | The only command that rewrites files: `oxlint --fix` and `oxfmt` in every package.                                 |
| `bun run dev`    | The site and the redirects through `alchemy dev --stage local` in `iac/`.                                                |
| `bun run plan`   | `alchemy plan --stage production`.                                                                                 |
| `bun run deploy` | Interactive `alchemy deploy --stage production`; `bun run destroy` tears the stage down.                           |

GitHub CI (`.github/workflows/ci.yml`) runs `bun run check` and, in its own job, `bun run build` on every push and pull request.

## Cloudflare Workers Builds

Workers Builds is attached to `jfa-dev-router`, the Worker that serves the site (it keeps its old name so that it keeps this trigger), and deploys the whole stack. GitHub CI is the check on other branches, so there is one trigger.

| Setting        | Value                                                           |
| -------------- | --------------------------------------------------------------- |
| Branch         | `main`                                                          |
| Build command  | `bun run ci:build` (`bun run check && bun run build`)           |
| Deploy command | `bun run ci:deploy` (`alchemy deploy --stage production --yes`) |
| Build cache    | On                                                              |
| Variables      | No `BUN_VERSION`; Bun comes from `packageManager`               |
| Watch paths    | Include `*`, exclude the paths below                            |

A push that touches only excluded paths starts no build; any other path builds.

The site's `build` first runs `fetch:playlists`, which refetches the playlists that still change (`isLive` in `web/site/src/playlists/catalog.ts`, currently only `20tracks`; a Replay stops changing once Apple closes its year) from Apple Music and Spotify into `web/site/public/playlists`, so each deploy ships fresh playlists without committing them. A Spotify lookup that fails keeps the committed link, and a playlist whose fetch fails keeps its committed snapshot. To refresh without a push, the site's production cron (`0 5 * * *`) posts to a Deploy Hook on `jfa-dev-router` (Settings > Builds > Deploy Hooks, branch `main`), whose URL is the `JFA_DEV_PLAYLISTS_DEPLOY_HOOK` secret.

| Exclude                  | Why                                                      |
| ------------------------ | -------------------------------------------------------- |
| `*README.md`             | Documentation; no build reads it.                        |
| `*AGENTS.md`             | Agent guidance.                                          |
| `*CLAUDE.md`             | Agent guidance.                                          |
| `LICENSE*`               | Not deployed.                                            |
| `.agents/*`              | Amp orb setup scripts.                                   |
| `.zed/*`                 | Editor settings.                                         |
| `.github/dependabot.yml` | Dependency update schedule; workflows stay in the build. |
| `*STANDARD.md`           | This document and any package's copy.                    |

oxfmt, the only `check` step that reads these paths as files to format, ignores them: the root `oxfmt.config.ts` exports the list of skipped docs (`README.md`, `AGENTS.md`, `CLAUDE.md`, `STANDARD.md`, bare names that match at any depth), and every package's `oxfmt.config.ts` spreads it into its `ignorePatterns`. The root config alone also ignores `.agents/**`, `.zed/**`, `.vscode/**`, `LICENSE*` and `.github/dependabot.yml`. A mistake in a skipped path therefore never fails the next unrelated build. The exception is `.github/dependabot.yml`: `ts-standard` also checks it for a `github-actions` entry, and its reference `ci.yml` filter skips it too. GitHub CI skips the same paths, plus `.vscode/**`.

## Exceptions

`standard.config.ts` holds them.

| Rule         | Where      | Why                                                                                                                                              |
| ------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pins/exact` | `web/docs` | `!web/docs` keeps the old docs' source out of the workspace, so nothing installs what it names. ts-standard 0.7.0 checks it all the same. |
