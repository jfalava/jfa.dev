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
  SearchServices,
  readPlaylist,
} from "./data.ts";
import { negotiateLocale } from "./keweke/text/locale.ts";
import type { Locale } from "./keweke/text/locale.ts";
import { readNowPlaying } from "./playlists/now-playing.server.ts";
import { readRail } from "./rail.ts";
import { readRepositories } from "./repositories.server.ts";
import { SiteRoute } from "./routes.ts";
import { readProviderOrder } from "./services/provider-order.ts";
import type { SharedList } from "./share.ts";

/**
 * The site's server: it renders the address's tab and answers the browser's queries. Cloudflare serves the built files before this runs, except the root, whose
 * index.html is the unrendered template.
 */

export type SiteEnv = Readonly<{
  ASSETS: Fetcher;
  PRIVATE_FONTS?: { get(key: string): Promise<Pick<R2ObjectBody, "body" | "size"> | null> };
  /** Secrets Store bindings; a local Worker runs without them. */
  GITHUB_TOKEN?: unknown;
  LISTENBRAINZ_TOKEN?: unknown;
}>;

/** How long a page waits for its queries; the browser asks again for what misses it. */
const QUERY_BUDGET = "400 millis";

// Dank Mono v1.000 © 2018–2020 Phil Plückthun. Only these two faces are served.
const faces = {
  normal: "dank-mono-normal-normal-u0000-fed0cedce0.woff2",
  italic: "dank-mono-normal-italic-u0000-ecd87105c7.woff2",
};
const fontStyle = Object.entries(faces)
  .map(
    ([style, key]) =>
      `@font-face{font-family:"Dank Mono";font-style:${style};font-display:swap;unicode-range:U+0000-007F;src:url("/fonts/${key}") format("woff2")}`,
  )
  .join("");

const template = async (env: SiteEnv, url: URL): Promise<string> => {
  const response = await env.ASSETS.fetch(new URL("/", url));
  if (!response.ok) {
    throw new Error(`The page template answered ${response.status}`);
  }
  const html = await response.text();
  return env.PRIVATE_FONTS ? html.replace("</head>", `<style>${fontStyle}</style></head>`) : html;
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
  const providerOrder = readProviderOrder(cookies);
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
      Effect.map((props) => ({
        route: props.route,
        isRailCollapsed,
        providerOrder,
        locale,
        sharedList,
      })),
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
        SearchServices.toLayer(() => Effect.never),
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
      // The rail's width, the services' column order and the language are the visitor's own.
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
  if (url.pathname.startsWith("/fonts/")) {
    const key = Object.values(faces).find((file) => url.pathname === `/fonts/${file}`);
    const destination = request.headers.get("Sec-Fetch-Dest");
    if (
      !key ||
      request.headers.get("Origin") !== url.origin ||
      (destination && destination !== "font")
    ) {
      return new Response(null, { status: 404 });
    }
    const font = await env.PRIVATE_FONTS?.get(key);
    if (!font) {
      return new Response(null, { status: 404 });
    }
    return new Response(request.method === "HEAD" ? null : font.body, {
      headers: {
        "Content-Type": "font/woff2",
        "Content-Length": String(font.size),
        "Cross-Origin-Resource-Policy": "same-origin",
        "Cache-Control": "private, max-age=31536000, immutable",
        Vary: "Origin, Sec-Fetch-Dest",
      },
    });
  }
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
