import { Effect, Layer, Option, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { PlaylistId, PlaylistTracks, playlistPath } from "./playlists/catalog.ts";
import { NowPlaying, hold } from "./playlists/now-playing.ts";

/** What the sections read, from the Worker at `/api/<name>` or from a file of the build. */

/** The Worker could not be reached, or did not answer with what the page can read. */
const Unavailable = Schema.Literal("unavailable");

export const RepositoryLink = Schema.Struct({
  name: Schema.String,
  url: Schema.String,
  description: Schema.NullOr(Schema.String),
  stars: Schema.Finite,
});
export type RepositoryLink = typeof RepositoryLink.Type;

export const RepositoryLinks = Schema.Array(RepositoryLink);

export const REPOSITORIES_PATH = "/api/repositories";

/** The owner's public repositories, most recently pushed first. */
export class GetRepositories extends Query.Service<GetRepositories>()("site/GetRepositories", {
  args: {},
  success: RepositoryLinks,
  error: Unavailable,
  staleTime: "15 minutes",
}) {}

/** One playlist's tracks. */
export class GetPlaylist extends Query.Service<GetPlaylist>()("site/GetPlaylist", {
  args: { id: PlaylistId },
  success: PlaylistTracks,
  error: Unavailable,
  staleTime: "1 hour",
}) {}

export const NOW_PLAYING_PATH = "/api/now-playing";

/**
 * What the owner is playing. Every tab reads this one entry, so they share one request, and it
 * stops while no page that shows it is on screen. ListenBrainz can take most of a second, so
 * the server's page does not wait for it.
 */
export class GetNowPlaying extends Query.Service<GetNowPlaying>()("site/GetNowPlaying", {
  args: {},
  success: NowPlaying,
  staleTime: "5 seconds",
  refetchInterval: "10 seconds",
  server: false,
}) {}

/** The canvases saved in this browser, last edited first. The server has none to show. */
export class GetCanvases extends Query.Service<GetCanvases>()("site/GetCanvases", {
  args: {},
  success: Schema.Struct({
    canvases: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        width: Schema.Finite,
        height: Schema.Finite,
        layers: Schema.Int,
        updatedAt: Schema.Finite,
      }),
    ),
    /** Saved records this version can't read, which stay as they are. */
    unreadable: Schema.Int,
  }),
  error: Unavailable,
  // Another window may have changed them.
  staleTime: 0,
  server: false,
}) {}

export const ListName = Schema.Struct({
  id: Schema.String,
  alias: Schema.NullOr(Schema.String),
  title: Schema.String,
});
export type ListName = typeof ListName.Type;

/** Keweke's lists in this browser as they are named, last changed first. */
export const watchListNames: Stream.Stream<ReadonlyArray<ListName>> = Stream.unwrap(
  Effect.promise(async () => (await import("./keweke/client/storage.ts")).savedLists),
).pipe(
  Stream.map((lists = []) =>
    lists.map(({ id, snapshot: { alias, title } }) => ({ id, alias, title })),
  ),
);

/** The catalog's rows that match `q`, for the palette, and every category it can filter by. */
export class SearchServices extends Query.Service<SearchServices>()("site/SearchServices", {
  args: { q: Schema.String, category: Schema.optional(Schema.String) },
  success: Schema.Struct({
    q: Schema.String,
    /** Best first. None without a `q`. */
    services: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        /** The first provider's name for it, which finds the row again. */
        name: Schema.String,
        /** Every provider's name for it. */
        title: Schema.String,
        category: Schema.String,
      }),
    ),
    categories: Schema.Array(Schema.String),
  }),
  error: Unavailable,
  // The catalog ships with the build.
  staleTime: "1 hour",
  server: false,
}) {}

type Get = (path: string, signal: AbortSignal) => Promise<Response>;

const read = <A, I>(path: string, schema: Schema.Codec<A, I>, get: Get) =>
  Effect.tryPromise({
    try: async (signal) => {
      const response = await get(path, signal);
      if (!response.ok) {
        throw new Error(`${path} answered ${response.status}`);
      }
      return Schema.decodeUnknownPromise(schema)(await response.json());
    },
    catch: () => "unavailable" as const,
  });

/** A playlist's file, which the browser fetches and the Worker reads from its assets. */
export const readPlaylist = (id: PlaylistId, get: Get) =>
  read(playlistPath(id), PlaylistTracks, get);

const fromWorker: Get = (path, signal) => fetch(path, { signal });

/** The browser asks the Worker; the server reads in-process (site.server.ts). */
export const clientData = Layer.mergeAll(
  GetRepositories.toLayer(() => read(REPOSITORIES_PATH, RepositoryLinks, fromWorker)),
  GetPlaylist.toLayer(({ id }) => readPlaylist(id, fromWorker)),
  GetCanvases.toLayer(() =>
    Effect.tryPromise({
      try: async () => (await import("./opengraph/storage.ts")).listCanvases(),
      catch: () => "unavailable" as const,
    }),
  ),
  SearchServices.toLayer(({ q, category }) =>
    Effect.tryPromise({
      try: async () => {
        const { categoryNames, findServices, namesOf, rowIdOf } =
          await import("./services/services.ts");
        return {
          q,
          services: (q === "" ? [] : findServices(q, category)).map((service) => {
            const names = namesOf(service);
            return {
              id: rowIdOf(service),
              name: names[0] ?? service.description,
              title: names.join(" · "),
              category: service.categoryName,
            };
          }),
          categories: categoryNames,
        };
      },
      catch: () => "unavailable" as const,
    }),
  ),
  GetNowPlaying.toLayer(() =>
    Effect.gen(function* () {
      const next = yield* read(NOW_PLAYING_PATH, NowPlaying, fromWorker).pipe(
        Effect.catch(() =>
          Effect.sync((): NowPlaying => ({
            status: "unavailable",
            track: null,
            readAt: Date.now(),
          })),
        ),
      );
      const previous = AsyncResult.value(yield* GetNowPlaying.peek({}));
      return hold(Option.getOrUndefined(previous), next);
    }),
  ),
);
