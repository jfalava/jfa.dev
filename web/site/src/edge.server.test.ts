import { describe, expect, test } from "bun:test";

import { answerAtEdge } from "./edge.server.ts";

const answer = (path: string, country?: string, blocklist: string | null = null) => {
  const request = new Request(`https://jfa.dev${path}`);
  Object.defineProperty(request, "cf", { value: { country } });
  return answerAtEdge(request, {
    COUNTRY_BLOCKLIST: {
      get: (key) => Promise.resolve(key === "blocked-countries" ? blocklist : null),
    },
  });
};

test("keeps a listed crawler out, before the old addresses", async () => {
  const crawl = (path: string, userAgent: string) =>
    answerAtEdge(new Request(`https://jfa.dev${path}`, { headers: { "user-agent": userAgent } }), {
      COUNTRY_BLOCKLIST: {
        get: (key) => Promise.resolve(key === "blocked-crawlers" ? '["GPTBot"]' : null),
      },
    });
  expect((await crawl("/", "Mozilla/5.0 (compatible; GPTBot/1.2)"))?.status).toBe(403);
  expect((await crawl("/docs", "GPTBot"))?.status).toBe(403);
  expect(await crawl("/", "Mozilla/5.0 (compatible; Googlebot/2.1)")).toBeUndefined();
});

describe("country blocklist", () => {
  test("keeps a listed country out of every address", async () => {
    expect((await answer("/", "CN", '["RU"," cn "]'))?.status).toBe(403);
    expect((await answer("/docs", "T1", '["T1"]'))?.status).toBe(403);
  });

  test("lets everyone else in", async () => {
    expect(await answer("/", "ES", '["CN"]')).toBeUndefined();
    expect(await answer("/", undefined, '["CN"]')).toBeUndefined();
    expect(await answer("/", "CN", "[]")).toBeUndefined();
    expect(await answer("/", "CN")).toBeUndefined();
    expect(await answerAtEdge(new Request("https://jfa.dev/"), {})).toBeUndefined();
  });

  test("lets no one in on a list it can't read", async () => {
    for (const broken of ['{"CN":true}', "CN", '["China"]', '["CN", 1]']) {
      expect((await answer("/", "ES", broken))?.status, broken).toBe(503);
    }
  });
});

test("answers the addresses of older versions, and not their look-alikes", async () => {
  const statusAndLocation = async (path: string) => {
    const response = await answer(path);
    return response && [response.status, response.headers.get("location")];
  };
  expect(await statusAndLocation("/playlist?list=replay-2021")).toEqual([
    301,
    "https://jfa.dev/playlists?list=replay-2021",
  ]);
  expect(await statusAndLocation("/branding/assets/app.js?v=1")).toEqual([
    301,
    "https://ui.jfa.dev/",
  ]);
  expect(await statusAndLocation("/docs")).toEqual([410, null]);
  expect(await statusAndLocation("/docs/keweke/lists")).toEqual([410, null]);
  for (const path of ["/", "/playlists", "/brandings", "/docsify"]) {
    expect(await statusAndLocation(path), path).toBeUndefined();
  }
});
