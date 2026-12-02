# jfa.dev

Small web tools I build and use.

## Apps

- [OpenGraph](https://jfa.dev/opengraph/): design OpenGraph images and social banners in a layer editor
- [Hyperscaler Services](https://jfa.dev/hyperscaler-services/): find the equivalent service on AWS, Azure, GCP, Oracle Cloud and Cloudflare
- [KEWEKE](https://jfa.dev/keweke/): yet another collaborative shopping list
- [PLAYLISTS](https://jfa.dev/playlists/): Apple Music playlists and what I'm playing on ListenBrainz
- [DOCS](https://jfa.dev/docs/): how the jfa.dev apps work
- [Branding](https://jfa.dev/branding/): the shared UI kit behind every jfa.dev app

Taglines live in `common/src/web-packages.ts`; keep this list in sync with it.

## Development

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

| Exclude                               | Why                                                                |
| ------------------------------------- | ------------------------------------------------------------------ |
| `*README.md`                          | Documentation; no build reads it.                                  |
| `*AGENTS.md`                          | Agent guidance.                                                    |
| `LICENSE*`                            | Not deployed.                                                      |
| `.agents/*`                           | Amp orb setup scripts.                                             |
| `.github/*`                           | GitHub workflows and Dependabot.                                   |
| `.gitignore`                          | Git only.                                                          |
| `tools/*`                             | `ui-lint`, a check that GitHub CI runs; the deploy never reads it. |
| `*oxlint.config.ts`                   | Lint config; GitHub CI checks lint.                                |
| `*.oxfmtrc.json`                      | Format config; GitHub CI checks formatting.                        |
| `*.test.ts`                           | Tests; GitHub CI runs them and no Worker bundles them.             |
| `*.test.tsx`                          | Tests, as above.                                                   |
| `web/keweke/test/*`                   | Keweke's Workers test harness (`bun run test:workers`).            |
| `web/keweke/vitest.workers.config.ts` | Config for that harness.                                           |
| `web/keweke/wrangler.test.jsonc`      | Config for that harness.                                           |
