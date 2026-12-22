import { Schema } from "effect";

/** What the site's Worker does before and besides its pages: who may enter, old addresses, the daily rebuild. */

export type EdgeEnv = Readonly<{
  /** Production alone has the blocklist and the hook. */
  COUNTRY_BLOCKLIST?: { get(key: string): Promise<string | null> };
  /** Secrets Store binding with the URL of the Workers Builds Deploy Hook. */
  PLAYLISTS_DEPLOY_HOOK?: { get(): Promise<string> };
}>;

const BLOCKLIST_KEY = "blocked-countries";
/** ISO 3166 codes, and `T1`, which Cloudflare gives Tor. */
const isCountryCode = Schema.is(Schema.String.check(Schema.isPattern(/^(?:[A-Z]{2}|T1)$/)));
const decodeBlocklist = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Array(Schema.String)),
);

/** Throws on a blocklist it can't read in full, so that a typo never lets a country in. */
const isBlocked = async (request: Request, env: EdgeEnv): Promise<boolean> => {
  const country = request.cf?.country;
  if (!isCountryCode(country) || env.COUNTRY_BLOCKLIST === undefined) {
    return false;
  }
  const value = await env.COUNTRY_BLOCKLIST.get(BLOCKLIST_KEY);
  const blocked = value === null ? [] : decodeBlocklist(value);
  const codes = blocked.map((code) => code.trim().toUpperCase());
  if (!codes.every(isCountryCode)) {
    throw new Error(`${BLOCKLIST_KEY} holds an invalid country code`);
  }
  return codes.includes(country);
};

const isUnder = (pathname: string, mount: string): boolean =>
  pathname === mount || pathname.startsWith(`${mount}/`);

/** An address that an older version of the site answered. */
const answerOldAddress = (url: URL): Response | undefined => {
  if (isUnder(url.pathname, "/playlist")) {
    const moved = new URL(url);
    moved.pathname = `/playlists${url.pathname.slice("/playlist".length)}`;
    return Response.redirect(moved.href, 301);
  }
  if (isUnder(url.pathname, "/branding")) {
    return Response.redirect("https://ui.jfa.dev/", 301);
  }
  if (isUnder(url.pathname, "/docs")) {
    return new Response("Gone", { status: 410 });
  }
  return undefined;
};

/** The answer to a request that no page should see, or undefined. */
export const answerAtEdge = async (
  request: Request,
  env: EdgeEnv,
): Promise<Response | undefined> => {
  try {
    if (await isBlocked(request, env)) {
      return new Response("Access denied", { status: 403 });
    }
  } catch (error) {
    // oxlint-disable-next-line eslint/no-console -- Workers Logs collects console output; this says why every visitor gets a 503.
    console.error("The country blocklist could not be read", error);
    return new Response("Country access policy unavailable", { status: 503 });
  }
  return answerOldAddress(new URL(request.url));
};

/** Rebuilds the site, whose build fetches the playlists that still change. */
export const rebuildPlaylists = async (env: EdgeEnv): Promise<void> => {
  if (env.PLAYLISTS_DEPLOY_HOOK === undefined) {
    return;
  }
  const response = await fetch(await env.PLAYLISTS_DEPLOY_HOOK.get(), { method: "POST" });
  if (!response.ok) {
    throw new Error(`The deploy hook answered ${response.status}: ${await response.text()}`);
  }
};
