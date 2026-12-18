import { describe, expect, test } from "bun:test";

import router, {
  buildAssetPrefixes,
  findMatchingRoute,
  parseRoutesConfig,
  redirectBrandingPath,
  redirectLegacyPlaylistPath,
} from "./router";

const COUNTRY_BLOCKLIST_KEY = "blocked-countries";

const makeCountryBlocklist = (value: string | null) => ({
  get: async (key: string, _type: "text") => (key === COUNTRY_BLOCKLIST_KEY ? value : null),
});

const makeRequest = (url: string, country?: string): Request => {
  const request = new Request(url);
  if (country) {
    Object.defineProperty(request, "cf", { value: { country } });
  }
  return request;
};

describe("router configuration", () => {
  test("normalizes object route configuration", () => {
    expect(
      parseRoutesConfig(
        JSON.stringify({
          smoothTransitions: true,
          routes: [{ binding: "APP", path: "hyperscaler-services/", preload: true }],
        }),
      ),
    ).toEqual({
      smoothTransitions: true,
      routes: [{ binding: "APP", path: "/hyperscaler-services", preload: true }],
    });
  });

  test("rejects malformed route configuration", () => {
    expect(() => parseRoutesConfig("not-json")).toThrow("valid JSON");
    expect(() => parseRoutesConfig('{"routes":[{"binding":"APP"}]}')).toThrow(
      "invalid route definition",
    );
  });

  test("prefers static routes over dynamic routes of the same depth", () => {
    const match = findMatchingRoute("/opengraph/status", [
      { binding: "DYNAMIC", path: "/:service/status" },
      { binding: "OPENGRAPH", path: "/opengraph/status" },
    ]);

    expect(match).toEqual({
      route: { binding: "OPENGRAPH", path: "/opengraph/status" },
      mount: "/opengraph/status",
    });
  });

  test("does not use the root route as a catch-all", () => {
    const landing = { binding: "LANDING", path: "/" };
    const routes = [
      landing,
      { binding: "OPENGRAPH", path: "/opengraph" },
      { binding: "HYPERSCALER_SERVICES", path: "/hyperscaler-services" },
    ];

    expect(findMatchingRoute("/", routes)).toEqual({
      route: landing,
      mount: "/",
    });
    expect(findMatchingRoute("/assets/index.js", routes, ["/assets/"])).toEqual({
      route: landing,
      mount: "/",
    });
    expect(findMatchingRoute("/github.svg", routes, ["/github.svg"])).toEqual({
      route: landing,
      mount: "/",
    });
    expect(findMatchingRoute("/wp-admin.php", routes, ["/assets/"])).toBeNull();
  });

  test("routes the root app server-function endpoint to the root route", () => {
    const landing = { binding: "LANDING", path: "/" };
    const routes = [
      landing,
      { binding: "OPENGRAPH", path: "/opengraph" },
      { binding: "PLAYLISTS", path: "/playlists" },
    ];

    expect(
      findMatchingRoute("/_serverFn/getRepositoryLinks_a1b2c3", routes, ["/_serverFn/"]),
    ).toEqual({
      route: landing,
      mount: "/",
    });
    expect(findMatchingRoute("/_serverFn/x", routes, [])).toBeNull();
  });

  test("routes mount-scoped server-function requests under their mount", () => {
    const playlists = { binding: "PLAYLISTS", path: "/playlists" };
    const routes = [{ binding: "LANDING", path: "/" }, playlists];

    expect(
      findMatchingRoute("/playlists/_serverFn/getNowPlaying_a1b2c3", routes, ["/_serverFn/"]),
    ).toEqual({
      route: playlists,
      mount: "/playlists",
    });
  });

  test("forwards the root app server-function request with its original path", async () => {
    let forwardedUrl: string | undefined;
    const response = await router.fetch(
      new Request("https://jfa.dev/_serverFn/getRepositoryLinks_a1b2c3?payload=%5B0%5D"),
      {
        ROUTES: JSON.stringify({ routes: [{ binding: "LANDING", path: "/" }] }),
        ASSET_PREFIXES: JSON.stringify(["/_serverFn/"]),
        LANDING: {
          fetch: async (request: Request) => {
            forwardedUrl = request.url;
            return new Response("[]", {
              headers: { "content-type": "application/json" },
            });
          },
        },
      },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("[]");
    expect(forwardedUrl).toBe(
      "https://jfa.dev/_serverFn/getRepositoryLinks_a1b2c3?payload=%5B0%5D",
    );
  });

  test("forwards mount-scoped server-function requests without stripping the mount", async () => {
    let forwardedUrl: string | undefined;
    const response = await router.fetch(
      new Request("https://jfa.dev/playlists/_serverFn/getNowPlaying_a1b2c3"),
      {
        ROUTES: JSON.stringify({
          routes: [
            { binding: "LANDING", path: "/" },
            { binding: "PLAYLISTS", path: "/playlists" },
          ],
        }),
        ASSET_PREFIXES: JSON.stringify(["/_serverFn/"]),
        LANDING: { fetch: async () => new Response("landing") },
        PLAYLISTS: {
          fetch: async (request: Request) => {
            forwardedUrl = request.url;
            return new Response("[]", {
              headers: { "content-type": "application/json" },
            });
          },
        },
      },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("[]");
    expect(forwardedUrl).toBe("https://jfa.dev/playlists/_serverFn/getNowPlaying_a1b2c3");
  });

  test("returns 418 for requests outside the configured route mounts", async () => {
    const response = await router.fetch(new Request("https://jfa.dev/wp-admin.php"), {
      ROUTES: JSON.stringify({
        routes: [
          { binding: "LANDING", path: "/" },
          { binding: "OPENGRAPH", path: "/opengraph" },
          { binding: "HYPERSCALER_SERVICES", path: "/hyperscaler-services" },
        ],
      }),
    });

    expect(response.status).toBe(418);
    expect(await response.text()).toBe("I'm a teapot");
  });

  test("forwards OpenGraph assets under the worker mount", async () => {
    let forwardedPath: string | undefined;
    const response = await router.fetch(new Request("https://jfa.dev/opengraph/assets/app.js"), {
      ROUTES: JSON.stringify({
        routes: [
          { binding: "LANDING", path: "/" },
          { binding: "OPENGRAPH", path: "/opengraph", preserveMount: true },
        ],
      }),
      ASSET_PREFIXES: JSON.stringify(["/assets/", "/theme-init.js"]),
      LANDING: { fetch: async () => new Response("landing") },
      OPENGRAPH: {
        fetch: async (request: Request) => {
          const requestUrl = request.url;
          forwardedPath = new URL(requestUrl).pathname;
          return new Response("asset", {
            headers: { "content-type": "application/javascript" },
          });
        },
      },
      HYPERSCALER_SERVICES: { fetch: async () => new Response("forwarded") },
      KEWEKE: { fetch: async () => new Response("forwarded") },
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("asset");
    expect(forwardedPath).toBe("/opengraph/assets/app.js");
  });

  test("forwards the trailing-slash OG document under the worker mount", async () => {
    let forwardedPath: string | undefined;
    const response = await router.fetch(new Request("https://jfa.dev/opengraph/"), {
      ROUTES: JSON.stringify({
        routes: [
          { binding: "LANDING", path: "/" },
          { binding: "OPENGRAPH", path: "/opengraph", preserveMount: true },
        ],
      }),
      ASSET_PREFIXES: JSON.stringify(["/assets/", "/theme-init.js"]),
      LANDING: { fetch: async () => new Response("landing") },
      OPENGRAPH: {
        fetch: async (request: Request) => {
          const requestUrl = request.url;
          forwardedPath = new URL(requestUrl).pathname;
          return new Response("editor");
        },
      },
      HYPERSCALER_SERVICES: { fetch: async () => new Response("forwarded") },
      KEWEKE: { fetch: async () => new Response("forwarded") },
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("editor");
    expect(forwardedPath).toBe("/opengraph/");
  });

  test("rejects a country present in the KV blocklist before forwarding", async () => {
    const response = await router.fetch(makeRequest("https://jfa.dev/", "cn"), {
      ROUTES: JSON.stringify({ routes: [{ binding: "LANDING", path: "/" }] }),
      LANDING: { fetch: async () => new Response("forwarded") },
      OPENGRAPH: { fetch: async () => new Response("forwarded") },
      HYPERSCALER_SERVICES: { fetch: async () => new Response("forwarded") },
      COUNTRY_BLOCKLIST: makeCountryBlocklist(JSON.stringify(["CN", "RU"])),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toBe("Access denied");
  });

  test("forwards a country that is not present in the KV blocklist", async () => {
    const response = await router.fetch(makeRequest("https://jfa.dev/", "ES"), {
      ROUTES: JSON.stringify({ routes: [{ binding: "LANDING", path: "/" }] }),
      LANDING: { fetch: async () => new Response("forwarded") },
      OPENGRAPH: { fetch: async () => new Response("forwarded") },
      HYPERSCALER_SERVICES: { fetch: async () => new Response("forwarded") },
      COUNTRY_BLOCKLIST: makeCountryBlocklist(JSON.stringify(["CN", "RU"])),
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("forwarded");
  });

  test("allows requests without a country blocklist binding", async () => {
    const response = await router.fetch(makeRequest("https://jfa.dev/", "CN"), {
      ROUTES: JSON.stringify({ routes: [{ binding: "LANDING", path: "/" }] }),
      LANDING: { fetch: async () => new Response("forwarded") },
      OPENGRAPH: { fetch: async () => new Response("forwarded") },
      HYPERSCALER_SERVICES: { fetch: async () => new Response("forwarded") },
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("forwarded");
  });

  test("forwards service bindings with non-plain object tags", async () => {
    const landing = new Proxy(
      {
        fetch: async () => new Response("forwarded"),
      },
      {
        has: () => false,
      },
    );
    Object.defineProperty(landing, Symbol.toStringTag, { value: "Service" });
    const response = await router.fetch(makeRequest("https://jfa.dev/"), {
      ROUTES: JSON.stringify({ routes: [{ binding: "LANDING", path: "/" }] }),
      LANDING: landing,
      OPENGRAPH: { fetch: async () => new Response("forwarded") },
      HYPERSCALER_SERVICES: { fetch: async () => new Response("forwarded") },
      KEWEKE: { fetch: async () => new Response("forwarded") },
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("forwarded");
  });

  test("returns 503 for a malformed KV blocklist", async () => {
    const response = await router.fetch(makeRequest("https://jfa.dev/", "ES"), {
      ROUTES: JSON.stringify({ routes: [{ binding: "LANDING", path: "/" }] }),
      LANDING: { fetch: async () => new Response("forwarded") },
      OPENGRAPH: { fetch: async () => new Response("forwarded") },
      HYPERSCALER_SERVICES: { fetch: async () => new Response("forwarded") },
      COUNTRY_BLOCKLIST: makeCountryBlocklist('{"CN":true}'),
    });

    expect(response.status).toBe(503);
    expect(await response.text()).toBe("Country access policy unavailable");
  });

  test("supports exact-file and directory asset prefixes", () => {
    expect(buildAssetPrefixes('["icons/", "/manifest.json"]').slice(-2)).toEqual([
      "/icons/",
      "/manifest.json",
    ]);
  });

  test("redirects legacy /playlist mounts to /playlists", () => {
    const redirect = redirectLegacyPlaylistPath(
      new URL("https://jfa.dev/playlist/assets/app.js?v=1"),
    );

    expect(redirect?.status).toBe(301);
    expect(redirect?.headers.get("location")).toBe("https://jfa.dev/playlists/assets/app.js?v=1");
    expect(redirectLegacyPlaylistPath(new URL("https://jfa.dev/playlists"))).toBeNull();
  });

  test("returns a 301 for /playlist before route matching", async () => {
    const response = await router.fetch(new Request("https://jfa.dev/playlist/?q=now"), {
      ROUTES: JSON.stringify({
        routes: [
          { binding: "LANDING", path: "/" },
          { binding: "PLAYLISTS", path: "/playlists", preserveMount: true },
        ],
      }),
      LANDING: { fetch: async () => new Response("landing") },
      PLAYLISTS: { fetch: async () => new Response("playlists") },
    });

    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://jfa.dev/playlists/?q=now");
  });

  test("sends every /branding path to ui.jfa.dev before the mount, and leaves look-alikes", async () => {
    let forwarded = false;
    const env = {
      ROUTES: JSON.stringify({
        routes: [
          { binding: "LANDING", path: "/" },
          { binding: "BRANDING", path: "/branding", preserveMount: true },
        ],
      }),
      LANDING: { fetch: async () => new Response("landing") },
      BRANDING: {
        fetch: async () => {
          forwarded = true;
          return new Response("branding");
        },
      },
    };
    for (const path of ["/branding", "/branding/", "/branding/assets/app.js?v=1"]) {
      const response = await router.fetch(new Request(`https://jfa.dev${path}`), env);
      expect(response.status).toBe(301);
      expect(response.headers.get("location")).toBe("https://ui.jfa.dev/");
    }
    expect(forwarded).toBe(false);
    expect(redirectBrandingPath(new URL("https://jfa.dev/brandings"))).toBeNull();
  });
});
