import { Effect, Layer, Option } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";

import { SiteApp } from "./App.ts";
import { serverCommands } from "./commands.ts";
import {
  GetCanvases,
  GetNowPlaying,
  GetPlaylist,
  GetRepositories,
  NOW_PLAYING_PATH,
  REPOSITORIES_PATH,
  readPlaylist,
} from "./data.ts";
import { negotiateLocale } from "./keweke/text/locale.ts";
import type { Locale } from "./keweke/text/locale.ts";
import { readNowPlaying } from "./playlists/now-playing.server.ts";
import { readRail } from "./rail.ts";
import { readRepositories } from "./repositories.server.ts";
import { SiteRoute } from "./routes.ts";
import type { SharedList } from "./share.ts";

/**
 * The site's server: it renders the address's tab and answers the browser's queries. Cloudflare serves the built files before this runs, except the root, whose
 * index.html is the unrendered template.
 */

export type SiteEnv = Readonly<{
  ASSETS: Fetcher;
  /** Secrets Store bindings; a local Worker runs without them. */
  GITHUB_TOKEN?: unknown;
  LISTENBRAINZ_TOKEN?: unknown;
}>;

/** How long a page waits for its queries; the browser asks again for what misses it. */
const QUERY_BUDGET = "400 millis";

const template = async (env: SiteEnv, url: URL): Promise<string> => {
  const response = await env.ASSETS.fetch(new URL("/", url));
  if (!response.ok) {
    throw new Error(`The page template answered ${response.status}`);
  }
  return response.text();
};

/** Reads a published list for its link's preview: null when no published list has the address. */
export type ReadSharedList = (address: string, locale: Locale) => Promise<SharedList | null>;

const page = async (
  request: Request,
  env: SiteEnv,
  url: URL,
  readSharedList: ReadSharedList,
): Promise<Response> => {
  const path = url.pathname + url.search;
  const resolved = SiteRoute.resolve(path);
  if (Option.isNone(resolved)) {
    return new Response("Not found", { status: 404 });
  }
  const { route, notFound, redirected, invalid } = resolved.value;
  // Another spelling of a page's address, or a search param it refuses.
  if (redirected || invalid.length > 0) {
    return new Response(null, {
      status: invalid.length > 0 ? 302 : 301,
      headers: { location: SiteRoute.print(route) },
    });
  }
  const cookies = request.headers.get("cookie") ?? "";
  const isRailCollapsed = readRail(cookies);
  const locale = negotiateLocale(cookies, request.headers.get("accept-language") ?? "");
  const sharedList =
    route._tag === "KewekeList"
      ? await readSharedList(route.params.address, locale).catch((error: unknown) => {
          // oxlint-disable-next-line eslint/no-console -- Workers Logs collects console output; the page goes out without the list's name.
          console.error("The shared list could not be read", error);
          return null;
        })
      : null;
  const rendered = await HtmlServer.renderToHtml(
    SiteApp,
    Router.props(SiteRoute).pipe(
      Effect.map((props) => ({ route: props.route, isRailCollapsed, locale, sharedList })),
    ),
    // The browser can't see the languages it asked for, so the props go with the page.
    { budget: QUERY_BUDGET, includeProps: true },
  ).pipe(
    Effect.provide(
      Layer.mergeAll(
        Router.static({ routes: SiteRoute, url: path }),
        GetRepositories.toLayer(() => Effect.promise(() => readRepositories(env.GITHUB_TOKEN))),
        GetPlaylist.toLayer(({ id }) =>
          readPlaylist(id, (file) => env.ASSETS.fetch(new URL(file, url))),
        ),
        // The browser alone asks for these (data.ts).
        GetNowPlaying.toLayer(() => Effect.never),
        GetCanvases.toLayer(() => Effect.never),
        serverCommands,
        AtomRegistry.layer,
      ),
    ),
    Effect.runPromise,
  );
  for (const failure of rendered.failures) {
    // oxlint-disable-next-line eslint/no-console -- Workers Logs collects console output; this records each failure of a server-rendered page.
    console.error("The page failed to render", failure);
  }
  return new Response(HtmlServer.document(await template(env, url), rendered), {
    status: rendered.failures.length > 0 ? 500 : notFound ? 404 : 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      // The rail's width and the language are the visitor's own.
      "cache-control": "private, no-cache",
    },
  });
};

/** Answers any request but those for Keweke's API. */
export const answerSite = async (
  request: Request,
  env: SiteEnv,
  readSharedList: ReadSharedList,
): Promise<Response> => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  if (url.pathname === REPOSITORIES_PATH) {
    return Response.json(await readRepositories(env.GITHUB_TOKEN));
  }
  if (url.pathname === NOW_PLAYING_PATH) {
    return Response.json(await readNowPlaying(env.ASSETS, url.origin, env.LISTENBRAINZ_TOKEN), {
      headers: { "cache-control": "no-store" },
    });
  }
  return page(request, env, url, readSharedList);
};
