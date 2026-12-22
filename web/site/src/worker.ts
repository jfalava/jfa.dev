import { Effect, Layer, Option } from "effect";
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
import { readNowPlaying } from "./playlists/now-playing.server.ts";
import { readRail } from "./rail.ts";
import { readRepositories } from "./repositories.server.ts";
import { SiteRoute } from "./routes.ts";

/**
 * The site's Worker: it renders the address's tab on the server and answers the browser's
 * queries. Cloudflare serves the built files before this runs, except the root, whose
 * index.html is the unrendered template.
 */

type SiteEnv = Readonly<{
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

const page = async (request: Request, env: SiteEnv, url: URL): Promise<Response> => {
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
  const isRailCollapsed = readRail(request.headers.get("cookie") ?? "");
  const rendered = await HtmlServer.renderToHtml(
    SiteApp,
    Router.props(SiteRoute).pipe(Effect.map((props) => ({ route: props.route, isRailCollapsed }))),
    { budget: QUERY_BUDGET },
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
      // The rail's width is the visitor's own (rail.ts).
      "cache-control": "private, no-cache",
    },
  });
};

export default {
  async fetch(request: Request, env: SiteEnv): Promise<Response> {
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
    return page(request, env, url);
  },
} satisfies ExportedHandler<SiteEnv>;
