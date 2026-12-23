import { secretFromBinding } from "@jfa.dev/common/secrets";
import { Schema } from "effect";

import { RepositoryLinks } from "./data.ts";
import type { RepositoryLink } from "./data.ts";

/** Reads the owner's repositories from GitHub for Home and `/api/repositories`. */

const SOURCE =
  "https://api.github.com/users/jfalava/repos?sort=pushed&direction=desc&per_page=100&type=owner";
const CACHE_NAME = "github-repositories-v2";
const CACHE_SECONDS = 15 * 60;

/** What the API returns while GitHub can't be read. */
const fallback: ReadonlyArray<RepositoryLink> = [
  {
    name: "jfa.dev",
    url: "https://github.com/jfalava/jfa.dev",
    description: "The source for this site",
    stars: 0,
  },
];

const GitHubRepositories = Schema.Array(
  Schema.Struct({
    name: Schema.String,
    html_url: Schema.String.check(Schema.isStartingWith("https://github.com/")),
    description: Schema.NullOr(Schema.String),
    stargazers_count: Schema.Finite,
    archived: Schema.optional(Schema.Boolean),
    fork: Schema.optional(Schema.Boolean),
  }),
);

/** The Secrets Store binding's token, or none where the Worker runs without the binding. */
const readToken = (binding: unknown): Promise<string> =>
  binding === undefined
    ? Promise.resolve("")
    : Schema.decodeUnknownPromise(secretFromBinding)(binding);

const fetchRepositories = async (token: string): Promise<ReadonlyArray<RepositoryLink>> => {
  const headers = new Headers({
    Accept: "application/vnd.github+json",
    "User-Agent": "jfa.dev",
    "X-GitHub-Api-Version": "2022-11-28",
  });
  // Without a token the Worker shares Cloudflare's addresses' 60 requests an hour.
  if (token !== "") {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const response = await fetch(SOURCE, { headers });
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status}`);
  }
  return Schema.decodeUnknownSync(GitHubRepositories)(await response.json())
    .filter((repository) => repository.archived !== true && repository.fork !== true)
    .map(({ name, html_url, description, stargazers_count }) => ({
      name,
      url: html_url,
      description,
      stars: stargazers_count,
    }));
};

/**
 * The owner's own repositories, neither archived nor forks, most recently pushed first. A list
 * is kept in the data centre's cache; a failure never is.
 */
export const readRepositories = async (
  tokenBinding: unknown,
): Promise<ReadonlyArray<RepositoryLink>> => {
  try {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(SOURCE);
    if (cached !== undefined) {
      return Schema.decodeUnknownSync(RepositoryLinks)(await cached.json());
    }
    const repositories = await fetchRepositories(await readToken(tokenBinding));
    await cache.put(
      SOURCE,
      Response.json(repositories, {
        headers: { "Cache-Control": `max-age=${CACHE_SECONDS}` },
      }),
    );
    return repositories;
  } catch (error) {
    // oxlint-disable-next-line eslint/no-console -- Workers Logs collects console output; this records why the API returned its fallback.
    console.warn("The GitHub repositories could not be read", error);
    return fallback;
  }
};
