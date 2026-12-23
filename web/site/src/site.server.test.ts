import { describe, expect, test } from "bun:test";

import { services } from "./services/services.ts";
import { answerSite } from "./site.server.ts";
import type { ReadSharedList } from "./site.server.ts";

const template = `<!doctype html><html><head></head><body><div id="app"><!--app-html--></div></body></html>`;

// Bun has no `caches`, so the repositories are always the fallback here.
const get = (
  path: string,
  headers: Record<string, string> = {},
  readSharedList: ReadSharedList = () => Promise.resolve(null),
) =>
  answerSite(
    new Request(`https://jfa.dev${path}`, { headers }),
    {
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
    },
    readSharedList,
  );

/** A page's title and the tags that link previews and search engines read. */
const headOf = async (response: Response) => {
  const html = await response.text();
  const tag = (pattern: RegExp) => pattern.exec(html)?.[1];
  return {
    title: tag(/<title[^>]*>([^<]*)</),
    canonical: tag(/rel="canonical" href="([^"]*)"/),
    robots: tag(/name="robots" content="([^"]*)"/),
    ogTitle: tag(/property="og:title" content="([^"]*)"/),
    description: tag(/property="og:description" content="([^"]*)"/),
    image: tag(/property="og:image" content="([^"]*)"/),
  };
};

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
    expect(html).toContain("Hey, I’m Jorge Fernando.");
    expect(html).toContain("I write code,");
    expect(html).toContain('href="https://bsky.app/profile/jfalava.com"');
    expect(html.includes("data-rail")).toBe(true);
    expect((await (await get("/")).text()).includes("data-rail")).toBe(false);
  });

  test("includes GitHub repositories in the sidebar even outside Home", async () => {
    const html = await (await get("/playlists")).text();
    const group = html.split('aria-label="Projects"')[1]?.split("</section>")[0];
    expect(group).toContain('href="https://github.com/jfalava/jfa.dev" target="_blank"');
    expect(group).toContain("jfa.dev (opens in a new tab)");
  });

  test("gives a playlist its own title, card and canonical address", async () => {
    expect(await headOf(await get("/playlists?list=replay-2021"))).toMatchObject({
      title: "Replay 2021 · Playlists by JFA",
      canonical: "https://jfa.dev/playlists?list=replay-2021",
      image: "https://jfa.dev/og/playlists/replay-2021.jpg",
    });
    // The default playlist's own address is a second one for the section's page.
    expect(await headOf(await get("/playlists?list=20tracks"))).toMatchObject({
      canonical: "https://jfa.dev/playlists",
      image: "https://jfa.dev/og/playlists.jpg",
    });
  });

  test("names a published list in its link's preview and keeps it out of search", async () => {
    const list = "/keweke/weekend-abcde";
    const read: ReadSharedList = (address, locale) =>
      Promise.resolve({ address, title: "Weekend <3", description: `3 items in ${locale}` });
    expect(await headOf(await get(list, { "accept-language": "es" }, read))).toEqual({
      title: "Weekend &lt;3 · KEWEKE by JFA",
      canonical: undefined,
      robots: "noindex",
      ogTitle: "Weekend &lt;3 · KEWEKE by JFA",
      description: "3 items in es-ES",
      image: "https://jfa.dev/og/keweke/list.jpg",
    });

    const failed = await get(list, {}, () => Promise.reject(new Error("no storage")));
    expect(failed.status).toBe(200);
    expect((await headOf(failed)).ogTitle).toBe("KEWEKE by JFA");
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
