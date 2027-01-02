import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";

import { version } from "@jfalava/ui-brand/package.json";

import { services } from "./services/services.ts";
import { answerSite } from "./site.server.ts";
import type { ReadSharedList, SiteEnv } from "./site.server.ts";

const template = `<!doctype html><html><head></head><body><div id="app"><!--app-html--></div></body></html>`;

const get = (
  path: string,
  headers: Record<string, string> = {},
  readSharedList: ReadSharedList = () => Promise.resolve(null),
  fonts?: SiteEnv["PRIVATE_FONTS"],
) =>
  answerSite(
    new Request(`https://jfa.dev${path}`, { headers }),
    {
      PRIVATE_FONTS: fonts,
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
  // The browser alone has these. A null here would tell it that storage is blocked, or that the
  // visitor has no user, until it reads them.
  test("leaves what it can't know of KEWEKE out of the page's state", async () => {
    const pages = [
      ["/keweke", "lists"],
      ["/keweke/user", "person"],
      ["/keweke/01a2b49b-3d3f-7fce-a191-18e756439c71", "person"],
    ] as const;
    for (const [path, unread] of pages) {
      const html = await (await get(path)).text();
      expect(html, path).toContain('id="state"');
      expect(html, path).not.toContain(`"${unread}":null`);
    }
  });

  test("serves only the declared webfonts to same-origin font requests", async () => {
    const reads: Array<string> = [];
    const fonts = {
      get: (key: string) => {
        reads.push(key);
        return Promise.resolve({ body: new Blob([key]).stream(), size: key.length });
      },
    };
    const headers = { Origin: "https://jfa.dev", "Sec-Fetch-Dest": "font" };
    const html = await (await get("/playlists", {}, undefined, fonts)).text();
    const paths = html.match(/\/fonts\/dank-mono-[\w-]+\.woff2/g) ?? [];
    expect(paths).toHaveLength(2);
    expect(await (await get("/playlists")).text()).not.toContain("/fonts/dank-mono-");
    for (const path of paths) {
      const response = await get(path, headers, undefined, fonts);
      expect(response.headers.get("Content-Type")).toBe("font/woff2");
      expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
      expect(await response.text()).toBe(path.slice("/fonts/".length));
      expect((await get(path, {}, undefined, fonts)).status).toBe(404);
      expect(
        (await get(path, { ...headers, Origin: "https://other.example" }, undefined, fonts)).status,
      ).toBe(404);
      expect((await get(path, headers)).status).toBe(404);
    }
    expect((await get("/fonts/other.woff2", headers, undefined, fonts)).status).toBe(404);
    expect(reads).toHaveLength(2);
  });

  test("renders the brand signature once on every page", async () => {
    const pages = [
      ["/", 200],
      ["/hyperscaler-services", 200],
      ["/playlists", 200],
      ["/opengraph", 200],
      ["/keweke", 200],
      ["/keweke/user", 200],
      ["/keweke/01a2b49b-3d3f-7fce-a191-18e756439c71", 200],
      ["/opengraph/01a2b49b-3d3f-7fce-a191-18e756439c71", 200],
      ["/not-a-page", 404],
    ] as const;
    for (const [path, status] of pages) {
      const response = await get(path);
      const html = await response.text();
      expect(response.status, path).toBe(status);
      expect(html.match(/<jfa-signature\b/g) ?? [], path).toHaveLength(1);
      expect(html, path).toContain('aria-label="Animate Jorge Fernando Álava’s signature"');
    }
  });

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
    // Each filter's chip links to the table without that filter alone.
    expect(html).toMatch(/<a[^>]* href="\/hyperscaler-services\?provider=aws"/);
    expect(html).toMatch(/<a[^>]* href="\/hyperscaler-services\?q=lightsail"/);
  });

  test("renders the providers in the visitor's order, between Category and Description", async () => {
    const headings = async (cookie: string, search = "") => {
      const html = await (await get(`/hyperscaler-services${search}`, { cookie })).text();
      const [head = ""] = html.split("</thead>");
      return {
        columns: [...head.matchAll(/<th [^>]*>([^<]*)/g)].map((match) => match[1]),
        handles: [...head.matchAll(/aria-label="Reorder the (\w+) column"/g)].map(
          (match) => match[1],
        ),
      };
    };
    const catalog = ["AWS", "Azure", "GCP", "Oracle", "Cloudflare"];
    expect(await headings("a=b")).toEqual({
      columns: ["Category", ...catalog, "Description"],
      handles: catalog,
    });
    // An unknown or repeated provider is dropped, and one that was never saved goes last.
    const cookie = "a=b; site-providers=cloudflare.ibm.gcp.cloudflare.aws";
    const saved = ["Cloudflare", "GCP", "AWS", "Azure", "Oracle"];
    expect(await headings(cookie)).toEqual({
      columns: ["Category", ...saved, "Description"],
      handles: saved,
    });
    expect(await headings(cookie, "?provider=gcp")).toEqual({
      columns: ["Category", "GCP", "Description"],
      handles: [],
    });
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
    const html = await (await get("/", { cookie: "a=b; site-rail=expanded" })).text();
    expect(html).toContain("Hey, I’m Jorge Fernando.");
    expect(html).toContain("I write code,");
    expect(html).toContain('href="https://bsky.app/profile/jfalava.com"');
    expect(html.includes("data-rail")).toBe(false);
    expect((await (await get("/")).text()).includes("data-rail")).toBe(false);
    expect(
      (await (await get("/", { cookie: "a=b; site-rail=collapsed" })).text()).includes("data-rail"),
    ).toBe(true);
  });

  test("Home shows six marks up front and offers both editions of the full Atlas set", async () => {
    const html = (await (await get("/")).text())
      .split('class="atlas-picker"')[1]
      ?.split("</details>")[0];
    const brand = new URL(import.meta.resolve("@jfalava/ui-brand/package.json"));
    const names = readdirSync(new URL("atlas/", brand)).filter((name) => name.endsWith(".svg"));
    const grid = html?.split('aria-label="Poster mark"')[1]?.split("</div>")[0];
    const marks = grid?.match(/<button\b[^>]*>/g) ?? [];
    expect(marks.filter((tag) => !tag.includes(" hidden"))).toHaveLength(6);
    expect(html).toContain(`Browse all ${names.length + 1} marks`);
    expect(html).toContain('download="atlas-symbol-day.svg"');
    expect(html).toContain('download="atlas-symbol-night.svg"');
    for (const name of names) {
      expect(html).toContain(`/${version}/day/atlas/${name}`);
      expect(html).toContain(`/${version}/atlas/${name}`);
    }
  });

  test("shows projects and open source on Home only, outside the sidebar", async () => {
    const html = await (await get("/")).text();
    expect(html.split("</aside>")[0]).not.toContain('aria-label="Projects"');
    const group = html.split('aria-label="Projects"')[1]?.split("</section>")[0];
    for (const site of ["ui", "clanka", "machine-memory", "manifold", "outfitting"]) {
      expect(group).toContain(`href="https://${site}.jfa.dev/"`);
    }
    const source = html.split('aria-label="Open source"')[1]?.split("</section>")[0];
    expect(source).not.toContain("?tab=repositories");
    expect(source).toContain('href="https://github.com/jfalava/jfa.dev"');
    const playlists = await (await get("/playlists")).text();
    expect(playlists).not.toContain("https://ui.jfa.dev/");
    expect(playlists).not.toContain("clanka.jfa.dev");
    expect(playlists).not.toContain("site/GetRepositories");
  });

  test("Home uses GitHub descriptions for projects and ranks only the remaining repos by stars", async () => {
    const repositories = [
      { name: "recent", stars: 2, description: null },
      { name: "outfitting-manager", stars: 20, description: "Updated on GitHub" },
      { name: "ui", stars: 30, description: "UI packages" },
      { name: "popular", stars: 12, description: "Most starred" },
      { name: "older", stars: 2, description: null },
      { name: "new", stars: 0, description: null },
    ].map((repo) => ({ ...repo, url: `https://github.com/jfalava/${repo.name}` }));
    // Bun has no Workers Cache API. Supply the cached response for this render only.
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: { open: async () => ({ match: async () => Response.json(repositories) }) },
    });
    try {
      const html = await (await get("/")).text();
      const projects = html.split('aria-label="Projects"')[1]?.split("</section>")[0];
      expect(projects).toMatch(/Outfitting Manager.*Updated on GitHub.*outfitting\.jfa\.dev/s);
      expect(projects).toMatch(/Branding.*UI packages.*ui\.jfa\.dev/s);
      const source = html.split('aria-label="Open source"')[1]?.split("</section>")[0];
      expect(source).not.toContain("github.com/jfalava/ui");
      expect(source).not.toContain("outfitting-manager");
      expect(source).toMatch(/popular.*12.*Most starred.*recent.*older.*new/s);
      expect(source).not.toContain(">0<");
    } finally {
      Reflect.deleteProperty(globalThis, "caches");
    }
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
