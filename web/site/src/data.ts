import { Effect, Layer, Schema } from "effect";
import { Query } from "effect/ui";

/** What the sections read from the Worker, which answers each query at `/api/<name>`. */

export const RepositoryLink = Schema.Struct({ name: Schema.String, url: Schema.String });
export type RepositoryLink = typeof RepositoryLink.Type;

export const RepositoryLinks = Schema.Array(RepositoryLink);

export const REPOSITORIES_PATH = "/api/repositories";

/** The owner's public repositories, most recently pushed first. */
export class GetRepositories extends Query.Service<GetRepositories>()("site/GetRepositories", {
  args: {},
  success: RepositoryLinks,
  /** The Worker could not be reached. It answers a failure of GitHub's itself. */
  error: Schema.Literal("unavailable"),
  staleTime: "15 minutes",
}) {}

/** The browser asks the Worker; the server reads in-process (worker.ts). */
export const clientData = Layer.mergeAll(
  GetRepositories.toLayer(() =>
    Effect.tryPromise({
      try: async (signal) => {
        const response = await fetch(REPOSITORIES_PATH, { signal });
        if (!response.ok) {
          throw new Error(`${REPOSITORIES_PATH} answered ${response.status}`);
        }
        return Schema.decodeUnknownPromise(RepositoryLinks)(await response.json());
      },
      catch: () => "unavailable" as const,
    }),
  ),
);
