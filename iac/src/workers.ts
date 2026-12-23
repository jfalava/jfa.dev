import { resolve } from "node:path";

import { remote, Stack } from "alchemy";
import { adopt } from "alchemy/AdoptPolicy";
import { retain } from "alchemy/RemovalPolicy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import type { Output } from "alchemy/Output";
import { State } from "alchemy/State";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

import type { StageConfig, WorkerConfig } from "./config";

const repositoryRoot = resolve(import.meta.dirname, "../..");

function workerDefaults(config: WorkerConfig) {
  return {
    compatibility: {
      date: config.compatibilityDate,
      flags: ["nodejs_compat"],
    },
    observability: {
      enabled: config.observability,
    },
    workersDev: config.workersDev,
  };
}

/**
 * Asset-layer `_headers` rules for the directories whose files are named by their content.
 * Cloudflare's asset default is `max-age=0, must-revalidate`, which re-checks every file on
 * each page view.
 */
const immutableAssetHeaders = ["/assets", "/shared/fonts"]
  .map(
    (directory) =>
      `${directory}/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
  )
  .join("");

function localDev(port: number) {
  return {
    host: "0.0.0.0",
    port,
  };
}

export const defineWorkers = Effect.fn("defineWorkers")(function* (
  config: StageConfig,
) {
  const isLocal = config.stage === "local";
  const stack = yield* Stack;
  const stage = yield* Stage;
  const state = yield* yield* State;
  const resources = yield* state
    .list({ stack: stack.name, stage })
    .pipe(Effect.orDie);
  // Removing managed Secret declarations otherwise schedules their deletion.
  // Fail before planning until an operator explicitly forgets only these rows.
  const managedSecrets = resources.filter((fqn) =>
    [
      "PlaylistsSecretsStore",
      "PlaylistsLastfmApiKey",
      "PlaylistsLastfmUser",
    ].includes(fqn),
  );
  if (managedSecrets.length > 0) {
    return yield* Effect.die(
      new Error(
        `Secrets Store migration required for ${stack.name}/${stage}: ${managedSecrets.join(", ")}. See iac/README.md before deploying; do not delete the cloud secrets.`,
      ),
    );
  }
  // The Store provider adopts the account store without managing secret values.
  // Keep it live in dev so bindings read existing secrets, not an empty simulator.
  const secretsStore =
    yield* Cloudflare.SecretsStore.Store("SharedSecretsStore").pipe(remote());

  const isProduction = config.stage === "production";
  const countryBlocklist =
    config.countryBlocklistName === undefined
      ? undefined
      : yield* Cloudflare.KV.Namespace(config.countryBlocklistName, {
          title: config.countryBlocklistName,
        }).pipe(adopt(true), retain());
  const kewekeAdminAccess = isProduction
    ? yield* Cloudflare.Access.Application("KewekeAdminAccessApp", {
        type: "self_hosted",
        name: "Keweke Admin",
        domain: "jfa.dev/keweke/admin",
        sessionDuration: "24h",
        policies: ["6a8e2dfe-13b4-47f5-a954-94ff71425465"],
      }).pipe(adopt(true))
    : undefined;

  const durableObject = (className: string) =>
    Cloudflare.DurableObject(className, { className });
  type SiteEnvironment = {
    KEWEKE_LISTS: ReturnType<typeof durableObject>;
    KEWEKE_ALIASES: ReturnType<typeof durableObject>;
    KEWEKE_PAIRING: ReturnType<typeof durableObject>;
    KEWEKE_PASSKEY_SESSIONS: ReturnType<typeof durableObject>;
    KEWEKE_USERS: ReturnType<typeof durableObject>;
    KEWEKE_ACCESS_TEAM_DOMAIN?: string;
    KEWEKE_ACCESS_ADMIN_AUD?: string | Output<string>;
    COUNTRY_BLOCKLIST?: typeof countryBlocklist;
  };
  const siteEnv: SiteEnvironment = {
    KEWEKE_LISTS: durableObject("KewekeList"),
    KEWEKE_ALIASES: durableObject("KewekeAliasDirectory"),
    KEWEKE_PAIRING: durableObject("KewekePairingSession"),
    KEWEKE_PASSKEY_SESSIONS: durableObject("KewekePasskeySession"),
    KEWEKE_USERS: durableObject("KewekeUserDirectory"),
  };
  if (kewekeAdminAccess !== undefined) {
    siteEnv.KEWEKE_ACCESS_TEAM_DOMAIN = "jfa-d.cloudflareaccess.com";
    siteEnv.KEWEKE_ACCESS_ADMIN_AUD = kewekeAdminAccess.aud;
  }
  if (countryBlocklist !== undefined) {
    siteEnv.COUNTRY_BLOCKLIST = countryBlocklist;
  }

  const siteOptions = {
    ...workerDefaults(config.workers.site),
    name: config.workers.site.name,
    rootDir: resolve(repositoryRoot, "web/site"),
    main: resolve(repositoryRoot, "web/site/src/worker.ts"),
    // By default only the site's own files decide whether it is rebuilt.
    memo: { include: ["**/*", "../../common/src/**"], lockfile: true },
    assets: {
      // index.html is the unrendered template, so the Worker answers the root itself.
      runWorkerFirst: ["/"],
      headers: immutableAssetHeaders,
    },
    env: siteEnv,
  };
  if (config.workers.site.domain !== undefined) {
    Object.assign(siteOptions, { domain: config.workers.site.domain });
  }
  if (isLocal) {
    Object.assign(siteOptions, { dev: localDev(8795) });
  }
  // Production rebuilds daily through a Workers Builds Deploy Hook, and the
  // build fetches the playlists that still change (web/site `fetch:playlists`).
  if (isProduction) {
    Object.assign(siteOptions, { crons: ["0 5 * * *"] });
  }
  // The logical ID of the router this Worker replaced. Another ID would delete that Worker.
  const site = yield* Cloudflare.Website.Vite("RouterWorker", siteOptions).pipe(
    adopt(true),
  );
  if (isProduction) {
    yield* site.bind("SiteFonts", {
      bindings: [
        {
          type: "r2_bucket",
          name: "PRIVATE_FONTS",
          bucketName: "jfa-dev-private-fonts",
        },
      ],
    });
  }
  // Existing secrets, bound without managing their lifecycle or values. Real store
  // IDs also use Alchemy's remote bindings proxy during local development.
  const secret = (name: string, secretName: string) => ({
    type: "secrets_store_secret" as const,
    name,
    storeId: secretsStore.storeId,
    secretName,
  });
  yield* site.bind("SiteSecrets", {
    bindings: [
      // Both buy a rate limit of their own instead of the one Cloudflare's addresses share.
      secret("GITHUB_TOKEN", "JFA_DEV_GITHUB_TOKEN"),
      secret("LISTENBRAINZ_TOKEN", "JFA_DEV_LISTENBRAINZ_TOKEN"),
      ...(isProduction
        ? [secret("PLAYLISTS_DEPLOY_HOOK", "JFA_DEV_PLAYLISTS_DEPLOY_HOOK")]
        : []),
    ],
  });

  const redirectsOptions = {
    ...workerDefaults(config.workers.redirects),
    name: config.workers.redirects.name,
    main: resolve(repositoryRoot, "function/redirects/src/redirects.ts"),
  };
  if (config.workers.redirects.domain !== undefined) {
    Object.assign(redirectsOptions, {
      domain: config.workers.redirects.domain,
    });
  }
  if (isLocal) {
    Object.assign(redirectsOptions, { dev: localDev(8781) });
  }
  const redirects = yield* Cloudflare.Worker(
    "RedirectsWorker",
    redirectsOptions,
  ).pipe(adopt(true));

  return { site, redirects };
});
