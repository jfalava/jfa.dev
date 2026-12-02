import { describe, expect, test } from "bun:test";

import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { evaluate } from "alchemy/Output";
import type { ResourceBinding } from "alchemy/Resource";
import { InMemoryService, State, StateStoreError } from "alchemy/State";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { getStageConfig } from "./config";
import { defineWorkers } from "./workers";

const compile = async (
  stage: string,
  resources: Array<string> = [],
  unavailable = false,
) => {
  const service = await Effect.runPromise(InMemoryService());
  const state = Layer.succeed(
    State,
    Effect.succeed({
      ...service,
      list: ({ stack, stage: requestedStage }) =>
        unavailable
          ? Effect.fail(new StateStoreError({ message: "state unavailable" }))
          : Effect.succeed(
              stack === "jfa-dev" && requestedStage === stage ? resources : [],
            ),
    }),
  );
  const stack = Alchemy.Stack.of({
    name: "jfa-dev",
    stage,
    resources: {},
    bindings: {},
    actions: {},
  });
  await Effect.runPromise(
    defineWorkers(getStageConfig(stage)).pipe(
      Effect.provide(state),
      Effect.provideService(Alchemy.Stack, stack),
      Effect.provideService(Alchemy.Stage, stage),
      Effect.provideService(Cloudflare.Providers, {
        kind: "ProviderCollection",
        providers: {},
        get: () => undefined,
      }),
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({}))),
    ),
  );
  const workerBindings = (
    logicalId: string,
  ): Array<Cloudflare.Workers.WorkerBinding> => {
    const entries = stack.bindings[logicalId];
    if (entries === undefined) {
      throw new Error(`${logicalId} registered no bindings`);
    }
    return entries.flatMap(
      (
        entry: ResourceBinding<{
          bindings?: Array<Cloudflare.Workers.WorkerBinding>;
        }>,
      ) => entry.data.bindings ?? [],
    );
  };
  const bindings = await Effect.runPromise(
    evaluate(
      [
        ...workerBindings("LandingWorker"),
        ...workerBindings("PlaylistsMountedWorker"),
        // The router's service bindings reference other workers; keep its secrets.
        ...workerBindings("RouterWorker").filter(
          (binding) => binding.type === "secrets_store_secret",
        ),
      ],
      { SharedSecretsStore: { storeId: "discovered-account-store" } },
    ).pipe(Effect.provide(state)),
  );
  return { stack, bindings };
};

describe("Secrets Store ownership", () => {
  test.each(["local", "development", "production"])(
    "%s discovers the account store without CI configuration or secret values",
    async (stage) => {
      const { stack, bindings } = await compile(stage, ["RouterWorker"]);
      const stores = Object.values(stack.resources).filter((resource) =>
        resource.Type.startsWith("Cloudflare.SecretsStore"),
      );
      expect(stores).toHaveLength(1);
      expect(stores[0]?.Type).toBe("Cloudflare.SecretsStore");
      // A local simulator store cannot read the existing account secrets.
      expect(stores[0]?.Mode).toBe("live");
      expect(
        bindings.filter((binding) => binding.name === "LISTENBRAINZ_TOKEN"),
      ).toEqual([
        {
          type: "secrets_store_secret",
          name: "LISTENBRAINZ_TOKEN",
          storeId: "discovered-account-store",
          secretName: "JFA_DEV_LISTENBRAINZ_TOKEN",
        },
      ]);
      // Only production rebuilds daily; another stage's cron would rebuild production.
      const rebuilds = stage === "production";
      expect(stack.resources.RouterWorker?.Props.crons).toEqual(
        rebuilds ? ["0 5 * * *"] : undefined,
      );
      expect(
        bindings.filter((binding) => binding.name === "PLAYLISTS_DEPLOY_HOOK"),
      ).toEqual(
        rebuilds
          ? [
              {
                type: "secrets_store_secret",
                name: "PLAYLISTS_DEPLOY_HOOK",
                storeId: "discovered-account-store",
                secretName: "JFA_DEV_PLAYLISTS_DEPLOY_HOOK",
              },
            ]
          : [],
      );
      expect(
        bindings.filter((binding) => binding.name === "GITHUB_TOKEN"),
      ).toEqual([
        {
          type: "secrets_store_secret",
          name: "GITHUB_TOKEN",
          storeId: "discovered-account-store",
          secretName: "JFA_DEV_GITHUB_TOKEN",
        },
      ]);
    },
  );

  test.each([
    "PlaylistsSecretsStore",
    "PlaylistsLastfmApiKey",
    "PlaylistsLastfmUser",
  ])("refuses to orphan the previously managed %s", async (resource) => {
    // oxlint-disable-next-line typescript/await-thenable -- bun-types types `rejects` matchers as void, but Bun returns a Promise that must be awaited
    await expect(compile("production", [resource])).rejects.toThrow(
      "Secrets Store migration required for jfa-dev/production",
    );
  });

  test("checks the actual Alchemy stage, not the normalized development stage", async () => {
    // oxlint-disable-next-line typescript/await-thenable -- bun-types types `rejects` matchers as void, but Bun returns a Promise that must be awaited
    await expect(
      compile("preview-42", ["PlaylistsLastfmUser"]),
    ).rejects.toThrow(
      "Secrets Store migration required for jfa-dev/preview-42",
    );
  });

  test("does not treat a state backend failure as completed migration", async () => {
    // oxlint-disable-next-line typescript/await-thenable -- bun-types types `rejects` matchers as void, but Bun returns a Promise that must be awaited
    await expect(compile("production", [], true)).rejects.toThrow(
      "state unavailable",
    );
  });
});
