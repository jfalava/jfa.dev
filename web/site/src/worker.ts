import { ADMIN_PATH, answerAdmin } from "./keweke/admin.server.ts";
import { API_PATH } from "./keweke/api.ts";
import { answerKeweke } from "./keweke/server/api.server.ts";
import { readSharedList } from "./keweke/server/remote-list.ts";
import { answerSite } from "./site.server.ts";
import type { SiteEnv } from "./site.server.ts";

/** The Worker's entry: the site, Keweke's API and admin page, and the Durable Objects behind it. */

export * from "./keweke/server/objects.ts";

export default {
  fetch: (request, env) => {
    const { pathname } = new URL(request.url);
    if (pathname === ADMIN_PATH) {
      return answerAdmin(request, env);
    }
    return pathname.startsWith(API_PATH)
      ? answerKeweke(request, env, pathname)
      : answerSite(request, env, (address, locale) => readSharedList(env, address, locale));
  },
} satisfies ExportedHandler<Cloudflare.Env & SiteEnv>;
