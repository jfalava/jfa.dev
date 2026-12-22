import { answerKeweke } from "../src/keweke/server/api.server.ts";

/** Keweke's API and Durable Objects without the site, whose modules the test runner can't load. */

export * from "../src/keweke/server/objects.ts";

export default {
  fetch: (request, env) => answerKeweke(request, env, new URL(request.url).pathname),
} satisfies ExportedHandler<Cloudflare.Env>;
