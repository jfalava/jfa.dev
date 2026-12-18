import { handleMountedApp } from "./vmfe";
import type { RouteConfig, RoutesConfig, WorkerFetcher } from "./vmfe";

import { Hono } from "hono";

type CountryBlocklistBinding = {
  get(key: string, type: "text"): Promise<string | null>;
};

export type Bindings = {
  LANDING: WorkerFetcher;
  OG_IMG_GEN: WorkerFetcher;
  HYPERSCALER_SERVICES: WorkerFetcher;
  KEWEKE: WorkerFetcher;
  BRANDING: WorkerFetcher;
  DOCS: WorkerFetcher;
  PLAYLISTS: WorkerFetcher;
  ROUTES: string;
  ASSET_PREFIXES?: string;
  COUNTRY_BLOCKLIST?: CountryBlocklistBinding;
  /** Secrets Store binding holding the Workers Builds Deploy Hook URL (production only). */
  PLAYLISTS_DEPLOY_HOOK?: { get(): Promise<string> };
};

const app = new Hono<{ Bindings: Bindings }>();

const COUNTRY_BLOCKLIST_KEY = "blocked-countries";
const COUNTRY_BLOCKED_MESSAGE = "Access denied";
const COUNTRY_POLICY_UNAVAILABLE_MESSAGE = "Country access policy unavailable";
const COUNTRY_CODE_PATTERN = /^(?:[A-Z]{2}|T1)$/;

type JsonValue =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<JsonValue>
  | { readonly [key: string]: JsonValue };
type JsonObject = { readonly [key: string]: JsonValue };

type CountryCodeInput = JsonValue | undefined;

function isString(value: CountryCodeInput): value is string {
  return Object.prototype.toString.call(value) === "[object String]";
}

function isBoolean(value: JsonValue): value is boolean {
  return value === true || value === false;
}

function isJsonArray(value: JsonValue | undefined): value is ReadonlyArray<JsonValue> {
  return Array.isArray(value);
}

function parseJson(text: string): JsonValue {
  // SAFETY: JSON.parse without a reviver only produces JSON values; callers narrow the result.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- JSON.parse is typed `any`; its output is a JsonValue by construction
  return JSON.parse(text) as JsonValue;
}

function parseCountryCode(value: CountryCodeInput): string | undefined {
  if (!isString(value)) {
    return undefined;
  }

  const country = value.trim().toUpperCase();
  return COUNTRY_CODE_PATTERN.test(country) ? country : undefined;
}

function parseBlockedCountries(value: string | null): ReadonlySet<string> {
  if (value === null) {
    return new Set();
  }

  let parsed: JsonValue;
  try {
    parsed = parseJson(value);
  } catch (error) {
    throw new Error(
      `The ${COUNTRY_BLOCKLIST_KEY} KV value must be a JSON array of country codes: ${String(error)}`,
      { cause: error },
    );
  }

  if (!isJsonArray(parsed)) {
    throw new Error(`The ${COUNTRY_BLOCKLIST_KEY} KV value must be a JSON array of country codes`);
  }

  const countries = parsed.map((entry) => {
    const country = isString(entry) ? parseCountryCode(entry) : undefined;
    if (!country) {
      throw new Error(`The ${COUNTRY_BLOCKLIST_KEY} KV value contains an invalid country code`);
    }
    return country;
  });

  return new Set(countries);
}

export async function isCountryBlocked(
  request: Request,
  blocklist?: CountryBlocklistBinding,
): Promise<boolean> {
  const rawCountry = request.cf?.country;
  const country =
    Object.prototype.toString.call(rawCountry) === "[object String]"
      ? parseCountryCode(String(rawCountry))
      : undefined;
  if (!country || !blocklist) {
    return false;
  }

  const blockedCountries = parseBlockedCountries(
    await blocklist.get(COUNTRY_BLOCKLIST_KEY, "text"),
  );
  return blockedCountries.has(country);
}

export function segmentsMatch(
  routeSegments: Array<string>,
  pathnameSegments: Array<string>,
): boolean {
  if (routeSegments.length > pathnameSegments.length) {
    return false;
  }
  for (const [i, routeSeg] of routeSegments.entries()) {
    const pathSeg = pathnameSegments[i];
    if (routeSeg.startsWith(":")) {
      continue;
    }
    if (routeSeg !== pathSeg) {
      return false;
    }
  }
  return true;
}

export function findMatchingRoute(
  pathname: string,
  routeDefs: Array<RouteConfig>,
  rootAssetPrefixes: Array<string> = [],
): { route: RouteConfig; mount: string } | null {
  let matched: { route: RouteConfig; mount: string } | null = null;
  let matchedScore = 0;

  const pathnameSegments = pathname.split("/").filter(Boolean);

  for (const route of routeDefs) {
    if (route.path === "/") {
      const isRootDocument = pathname === "/";
      const isRootAsset = rootAssetPrefixes.some((prefix) =>
        prefix.endsWith("/") ? pathname.startsWith(prefix) : pathname === prefix,
      );
      if (!isRootDocument && !isRootAsset) {
        continue;
      }

      if (!matched) {
        matched = { route, mount: "/" };
        matchedScore = 0;
      }
      continue;
    }

    const routeSegments = route.path.split("/").filter(Boolean);

    if (!segmentsMatch(routeSegments, pathnameSegments)) {
      continue;
    }

    const score = routeSegments.reduce(
      (total, segment) => total + (segment.startsWith(":") ? 1 : 2),
      0,
    );
    if (score > matchedScore) {
      const mountSegments = pathnameSegments.slice(0, routeSegments.length);
      const mount = "/" + mountSegments.join("/");
      matched = { route, mount };
      matchedScore = score;
    }
  }

  return matched;
}

function getPreloadRoutes(routeDefs: Array<RouteConfig>, currentMount: string): Array<RouteConfig> {
  return routeDefs.filter((r) => r.preload && !r.path.includes(":") && r.path !== currentMount);
}

export function redirectLegacyPlaylistPath(url: URL): Response | null {
  const { pathname } = url;
  if (pathname !== "/playlist" && !pathname.startsWith("/playlist/")) {
    return null;
  }

  const redirected = new URL(url);
  redirected.pathname = `/playlists${pathname.slice("/playlist".length)}`;
  return Response.redirect(redirected.toString(), 301);
}

/** Branding moved to ui.jfa.dev, a single page, so every path under the old mount goes to its top. */
const BRANDING_HOME = "https://ui.jfa.dev/";

export function redirectBrandingPath(url: URL): Response | null {
  const { pathname } = url;
  if (pathname !== "/branding" && !pathname.startsWith("/branding/")) {
    return null;
  }
  return Response.redirect(BRANDING_HOME, 301);
}

function isRecord(value: JsonValue): value is JsonObject {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function normalizeRoutePath(path: string): string {
  const trimmed = path.trim();
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, "") : withLeadingSlash;
}

function isPatternList(value: JsonValue): value is Array<string> {
  return isJsonArray(value) && value.every((pattern) => isString(pattern) && pattern !== "");
}

function isOptional<T extends JsonValue>(
  value: JsonValue | undefined,
  guard: (candidate: JsonValue) => candidate is T,
): value is T | undefined {
  return value === undefined || guard(value);
}

function parseRoute(value: JsonValue): RouteConfig | null {
  if (!isRecord(value)) {
    return null;
  }

  const binding = isString(value.binding) ? value.binding.trim() : "";
  const path = isString(value.path) ? value.path.trim() : "";
  const preload = value.preload;
  const preloadExclude = value.preloadExclude;
  const preserveMount = value.preserveMount;

  if (
    !binding ||
    !path ||
    !isOptional(preload, isBoolean) ||
    !isOptional(preloadExclude, isPatternList) ||
    !isOptional(preserveMount, isBoolean)
  ) {
    return null;
  }

  const route: RouteConfig = {
    binding,
    path: normalizeRoutePath(path),
  };
  if (preload !== undefined) {
    route.preload = preload;
  }
  if (preloadExclude !== undefined) {
    route.preloadExclude = preloadExclude;
  }
  if (preserveMount !== undefined) {
    route.preserveMount = preserveMount;
  }
  return route;
}

export function parseRoutesConfig(routesJson: string): RoutesConfig {
  let parsed: JsonValue;

  try {
    parsed = parseJson(routesJson);
  } catch {
    throw new Error("ROUTES must contain valid JSON");
  }

  if (isJsonArray(parsed)) {
    const routes = parsed.map(parseRoute);
    if (!routes.length || !routes.every((route): route is RouteConfig => route !== null)) {
      throw new Error("ROUTES contains an invalid route definition");
    }

    return routes;
  }

  if (!isRecord(parsed) || !isJsonArray(parsed.routes)) {
    throw new Error("ROUTES must be an array or an object with a routes array");
  }

  const routes = parsed.routes.map(parseRoute);
  if (!routes.length || !routes.every((route): route is RouteConfig => route !== null)) {
    throw new Error("ROUTES contains an invalid route definition");
  }

  if (parsed.smoothTransitions !== undefined && !isBoolean(parsed.smoothTransitions)) {
    throw new Error("ROUTES smoothTransitions must be a boolean");
  }

  type RoutesObjectConfig = { smoothTransitions?: boolean; routes: Array<RouteConfig> };
  const config: RoutesObjectConfig = {
    routes,
  };
  if (parsed.smoothTransitions !== undefined) {
    config.smoothTransitions = parsed.smoothTransitions;
  }
  return config;
}

type FetcherCandidate = JsonValue | WorkerFetcher | CountryBlocklistBinding | undefined;

function isObject(value: FetcherCandidate): value is WorkerFetcher | CountryBlocklistBinding {
  return value !== null && value !== undefined && Object(value) === value;
}

function isFetcher(value: FetcherCandidate): value is WorkerFetcher {
  if (!isObject(value)) {
    return false;
  }

  // Cloudflare service bindings expose fetch through a host proxy whose property shape is not
  // guaranteed to support the `in` operator, so read the property instead of testing for it.
  const candidate: Partial<WorkerFetcher & CountryBlocklistBinding> = value;
  const fetcher = candidate.fetch;
  return Object.prototype.toString.call(fetcher).endsWith("Function]");
}

function isBindingName(env: Bindings, bindingName: string): bindingName is keyof Bindings {
  return bindingName in env;
}

function getServiceBinding(env: Bindings, bindingName: string): WorkerFetcher | null {
  if (!isBindingName(env, bindingName)) {
    return null;
  }

  const value = env[bindingName];
  return isFetcher(value) ? value : null;
}

app.all("*", async (c) => {
  try {
    if (await isCountryBlocked(c.req.raw, c.env.COUNTRY_BLOCKLIST)) {
      return c.text(COUNTRY_BLOCKED_MESSAGE, 403);
    }
  } catch (error) {
    // oxlint-disable-next-line no-console -- Workers Logs record the failure behind the 503 response
    console.error("Unable to evaluate country blocklist", error);
    return c.text(COUNTRY_POLICY_UNAVAILABLE_MESSAGE, 503);
  }

  let config: RoutesConfig;
  try {
    config = parseRoutesConfig(c.env.ROUTES);
  } catch (error) {
    // oxlint-disable-next-line no-console -- Workers Logs record the failure behind the 500 response
    console.error("Invalid router configuration", error);
    return c.json({ error: "Invalid router configuration" }, 500);
  }

  const routeDefs: Array<RouteConfig> = Array.isArray(config) ? config : config.routes;

  const requestUrl = new URL(c.req.url);
  const playlistRedirect = redirectLegacyPlaylistPath(requestUrl);
  if (playlistRedirect) {
    return playlistRedirect;
  }
  const brandingRedirect = redirectBrandingPath(requestUrl);
  if (brandingRedirect) {
    return brandingRedirect;
  }

  const pathname = requestUrl.pathname;
  const assetPrefixes = buildAssetPrefixes(c.env.ASSET_PREFIXES);
  const matched = findMatchingRoute(pathname, routeDefs, assetPrefixes);

  if (!matched) {
    return c.text("I'm a teapot", 418);
  }

  const binding = getServiceBinding(c.env, matched.route.binding);
  if (!binding) {
    return c.text(`Service binding "${matched.route.binding}" not found`, 502);
  }

  const preloadRoutes = getPreloadRoutes(routeDefs, matched.mount);

  return handleMountedApp(c.req.raw, binding, matched.mount, assetPrefixes, {
    smoothTransitions: !Array.isArray(config) ? config.smoothTransitions : undefined,
    preloadRoutes: preloadRoutes.length ? preloadRoutes : undefined,
    preserveMount: matched.route.preserveMount,
  });
});

export function buildAssetPrefixes(envVar?: string): Array<string> {
  const defaults = ["/assets/", "/static/", "/build/", "/_astro/", "/_next/", "/fonts/"];

  if (!envVar) {
    return defaults;
  }

  try {
    const custom = parseJson(envVar);
    if (isJsonArray(custom)) {
      const normalized = custom
        .filter((p): p is string => isString(p) && p.trim() !== "")
        .map((p) => {
          let n = p.trim();
          if (!n.startsWith("/")) {
            n = "/" + n;
          }
          return n;
        });
      return [...new Set([...defaults, ...normalized])];
    }
  } catch {
    // fall through
  }

  return defaults;
}

app.onError((error, c) => {
  // oxlint-disable-next-line no-console -- Workers Logs record the failure behind the 500 response
  console.error("Router request failed", error);
  return c.json({ error: "Internal server error" }, 500);
});

/**
 * The cron trigger rebuilds the stack through a Workers Builds Deploy Hook, so
 * the build refreshes the live playlists from Apple Music (`refresh:music`).
 */
async function triggerPlaylistsRebuild(env: Bindings): Promise<void> {
  if (env.PLAYLISTS_DEPLOY_HOOK === undefined) {
    return;
  }
  const response = await fetch(await env.PLAYLISTS_DEPLOY_HOOK.get(), { method: "POST" });
  if (!response.ok) {
    // oxlint-disable-next-line no-console -- Workers Logs record the failed rebuild trigger
    console.error("Playlists deploy hook failed", response.status, await response.text());
  }
}

export default {
  fetch: app.fetch,
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(triggerPlaylistsRebuild(env));
  },
} satisfies ExportedHandler<Bindings>;
