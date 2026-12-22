import { describe, expect, test } from "bun:test";

import { services } from "./services/services.ts";
import { answerSite } from "./site.server.ts";

const template = `<!doctype html><html><head></head><body><div id="app"><!--app-html--></div></body></html>`;

// Bun has no `caches`, so the repositories are always the fallback here.
const get = (path: string, headers: Record<string, string> = {}) =>
  answerSite(new Request(`https://jfa.dev${path}`, { headers }), {
    ASSETS: {
      fetch: (input) => {
        const { pathname } = new URL(input instanceof Request ? input.url : input);
        return Promise.resolve(
          new Response(
            pathname === "/" ? template : Bun.file(`${import.meta.dir}/../public${pathname}`),
          ),
        );
      },
      connect: () => {
        throw new Error("unused");
      },
    },
  });

const rowsIn = (html: string) => html.split('class="ui-ledger-row').length - 1;

describe("the site's Worker", () => {
  test("renders every service without JavaScript", async () => {
    const response = await get("/hyperscaler-services");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(rowsIn(html)).toBe(services.length);
    expect(html.includes('rel="canonical" href="https://jfa.dev/hyperscaler-services"')).toBe(true);
  });

  test("renders a link's search", async () => {
    const html = await (await get("/hyperscaler-services?q=lightsail&provider=aws")).text();
    expect(rowsIn(html)).toBe(1);
    expect(html.includes(">Lightsail</a>")).toBe(true);
    expect(html.includes("services-azure")).toBe(false);
  });

  test("renders the playlist the address names", async () => {
    const html = await (await get("/playlists?list=replay-2021")).text();
    expect(rowsIn(html)).toBe(36);
    expect(html.includes('<h1 class="sr-only">Playlists: Replay 2021</h1>')).toBe(true);
    expect(rowsIn(await (await get("/playlists")).text())).toBe(20);

    const unknown = await get("/playlists?list=replay-1999");
    expect([unknown.status, unknown.headers.get("location")]).toEqual([302, "/playlists"]);
  });

  test("renders the landing page, with the sidebar as the visitor left it", async () => {
    const html = await (await get("/", { cookie: "a=b; site-rail=collapsed" })).text();
    expect(html.includes("Open jfa.dev on GitHub")).toBe(true);
    expect(html.includes("data-rail")).toBe(true);
    expect((await (await get("/")).text()).includes("data-rail")).toBe(false);
  });

  test("answers other addresses with a 404 page or the canonical address", async () => {
    expect((await get("/nope")).status).toBe(404);
    const slash = await get("/hyperscaler-services/?q=s3");
    expect([slash.status, slash.headers.get("location")]).toEqual([
      301,
      "/hyperscaler-services?q=s3",
    ]);
  });
});
