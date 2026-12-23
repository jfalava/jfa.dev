# Workers

`src/workers.ts` deploys two Workers: `jfa-dev-router`, which is the whole site
(`web/site`), and `jfa-redirects`, which answers the old domains.

**Never change the site's logical ID (`RouterWorker`) or its name.** Alchemy would
delete the Worker and create another. The `jfa.dev` domain, the Workers Builds
trigger, the Deploy Hook and KEWEKE's stored lists and users all belong to it, and
Alchemy manages neither the trigger nor the hook. A `bun run plan` that shows
`[RouterWorker] replace` or `delete` must not be deployed.

# Licensed webfonts

Production binds the existing private `jfa-dev-private-fonts` R2 bucket as
`PRIVATE_FONTS`. Keep r2.dev and custom domains disabled. The site serves only
the two Dank Mono ASCII files named in `web/site/src/site.server.ts`. Visitors
can still save fonts their browser receives. Keep the binaries out of Git.

To rotate a face, upload the licensed WOFF2 under a new content-hashed key
before changing the filename in the site. Other stages use installed fonts
or Google Sans Code and need no bucket access.

# Secrets Store bindings

The site's Worker, `jfa-dev-router`, reads its ListenBrainz and GitHub tokens only
through Secrets Store bindings.
Alchemy discovers and adopts the account Secrets Store as `SharedSecretsStore`
and deploys references to existing secrets, never their values. No store-ID
environment variable is needed. The Store provider creates the account store
if none exists, but does not create secret records or delete the shared store
on teardown. The store must contain active secrets with the Workers scope:

| Worker binding                       | Existing secret name            |
| ------------------------------------ | ------------------------------- |
| `LISTENBRAINZ_TOKEN`                 | `JFA_DEV_LISTENBRAINZ_TOKEN`    |
| `GITHUB_TOKEN`                       | `JFA_DEV_GITHUB_TOKEN`          |
| `PLAYLISTS_DEPLOY_HOOK` (production) | `JFA_DEV_PLAYLISTS_DEPLOY_HOOK` |

`JFA_DEV_GITHUB_TOKEN` is a fine-grained personal access token with public
repository read access and no extra permissions; the home page uses it to list
recently pushed repositories without hitting GitHub's anonymous rate limit.
`JFA_DEV_LISTENBRAINZ_TOKEN` is the ListenBrainz user token for the account that
Playlists shows (`jfalava`); listens are public, so it only buys the account's
own rate limit instead of the per-IP anonymous one shared by Workers egress.
`JFA_DEV_PLAYLISTS_DEPLOY_HOOK` is the URL of the `jfa-dev-router` Workers Builds
Deploy Hook for `main`; the site's daily production cron posts to it so the
build refreshes the live playlists. Only production binds it.

Create and rotate values in Cloudflare Secrets Store outside this deployment.
CI needs permission to bind the secrets (Secrets Store Deployer), not their
values. Cloudflare deployment credentials and Alchemy state authentication are
still needed; these cannot be bootstrapped from a Worker runtime binding.

## One-time migration from Alchemy-managed secrets

**Do not deploy the new bindings until the old state records are detached.**
Removing managed `Secret` declarations otherwise deletes the actual secrets.
The stack refuses to plan or deploy while any of the three old records remains.
Adding `retain()` and removing a declaration in the same deployment does not
protect an existing record: retention must have been persisted previously.

With explicit operator approval, pause concurrent deployments and, from `iac/`:

1. In Cloudflare, verify the account store contains the secret names above
   with active status and Workers scope. Alchemy discovers its ID automatically.
2. List state using the same Cloudflare account/profile as deployment. Use the
   **actual Alchemy stage**, which defaults to `production` for the deploy script.
   `--backend cloudflare` avoids evaluating the guarded stack during migration:

   ```sh
   bunx --no-install alchemy state list jfa-dev/production --recursive --backend cloudflare
   ```

3. Forget **only** these exact records if present. These commands delete Alchemy
   state, not Cloudflare resources. These are the old Alchemy logical IDs, not
   the new `JFA_DEV_*` secret names. Never delete the stage or Worker records:

   ```sh
   bunx --no-install alchemy state delete jfa-dev/production/PlaylistsLastfmApiKey --backend cloudflare
   bunx --no-install alchemy state delete jfa-dev/production/PlaylistsLastfmUser --backend cloudflare
   bunx --no-install alchemy state delete jfa-dev/production/PlaylistsSecretsStore --backend cloudflare
   ```

   Add `--profile <deployment-profile>` to each command if deployment uses one.
   Repeat for other previously deployed stages before deploying them.

4. List state again to verify those records are absent and verify the Cloudflare
   secrets still exist. Generate a fresh `bun run plan`; it must bind existing
   secrets without creating, updating or deleting store secrets. Deploy only
   this migrated code, then verify Playlists now-playing in the target stage.
5. Remove `JFA_DEV_LASTFM_API_KEY` and `JFA_DEV_LASTFM_USER` from CI. Do not deploy
   the old secret-owning code again after forgetting its state.

## Local development

`bun run dev` pins `SharedSecretsStore` to Alchemy's remote provider so it
discovers the real account store instead of creating a local simulator store.
Worker bindings use Alchemy's remote Secrets Store proxy. This requires
Cloudflare authentication and access to those secrets;
use a separate development store/account if production credentials must not be
read locally. Alchemy does not create or seed secrets in this mode.

`.dev.vars`, plaintext Worker secrets and `process.env.*` are not fallback
sources. Plain Vite/Node preview without Worker bindings reads ListenBrainz
anonymously and lists repositories without a GitHub token.

## Cloudflare CI

Workers Builds deploys the whole stack from `main` with `bun run ci:build` and
`bun run ci:deploy` (`alchemy deploy --stage production --yes`). The trigger
settings and watch-path excludes are in the root README.
