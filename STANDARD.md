# Standard

The repo follows [`@jfalava/ts-standard`](https://github.com/jfalava/ts-standard); `bun run standard:check` checks it.

| Command          | What it does                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `bun run check`  | Read-only gate: every package's lint, format check, typecheck, tests and its `*:check` scripts, then the standard. |
| `bun run fix`    | The only command that rewrites files: `oxlint --fix` and `oxfmt` in every package.                                 |
| `bun run dev`    | Every app and Worker through `alchemy dev --stage local` in `iac/`.                                                |
| `bun run plan`   | `alchemy plan --stage production`.                                                                                 |
| `bun run deploy` | Interactive `alchemy deploy --stage production`; `bun run destroy` tears the stage down.                           |

GitHub CI (`.github/workflows/ci.yml`) runs `bun run check` on every push and pull request.

## Cloudflare Workers Builds

Workers Builds is attached to `jfa-dev-router` and deploys the whole stack. GitHub CI is the check on other branches, so there is one trigger.

| Setting        | Value                                                           |
| -------------- | --------------------------------------------------------------- |
| Branch         | `main`                                                          |
| Build command  | `bun run ci:build` (`bun run check && bun run build`)           |
| Deploy command | `bun run ci:deploy` (`alchemy deploy --stage production --yes`) |
| Build cache    | On                                                              |
| Variables      | No `BUN_VERSION`; Bun comes from `packageManager`               |
| Watch paths    | Include `*`, exclude the paths below                            |

A push that touches only excluded paths starts no build; any other path builds.

The playlists `build` first runs `refresh:music`, which refetches the playlists that still change (listed in that script, currently only `20tracks`; a Replay stops changing once Apple closes its year) from Apple Music, iTunes and Spotify into `web/playlists/src/data` and `public/data`, so each deploy ships fresh playlists without committing them. A lookup that fails keeps the committed value, and a playlist whose fetch fails keeps its committed snapshot. To refresh without a push, the router's production cron (`0 5 * * *`) posts to a Deploy Hook on `jfa-dev-router` (Settings > Builds > Deploy Hooks, branch `main`), whose URL is the `JFA_DEV_PLAYLISTS_DEPLOY_HOOK` secret.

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
