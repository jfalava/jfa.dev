import { checkVisitor } from "@jfalava/router";
import type { BlocklistBinding } from "@jfalava/router";

/** What the site's Worker does before and besides its pages: who may enter, old addresses, the daily rebuild. */

export type EdgeEnv = Readonly<{
  /** Production alone has the blocklist and the hook. */
  COUNTRY_BLOCKLIST?: BlocklistBinding;
  /** Secrets Store binding with the URL of the Workers Builds Deploy Hook. */
  PLAYLISTS_DEPLOY_HOOK?: { get(): Promise<string> };
}>;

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
  // checkVisitor refuses everyone when it has no list, and only production has one.
  const refusal = env.COUNTRY_BLOCKLIST && (await checkVisitor(request, env.COUNTRY_BLOCKLIST));
  return refusal ?? answerOldAddress(new URL(request.url));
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
