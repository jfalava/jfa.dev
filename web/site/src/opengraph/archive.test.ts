import { expect, test } from "bun:test";

import { strToU8, zipSync } from "fflate";

import { unpack } from "./archive.ts";

test("opens a project file saved before canvases had fonts", () => {
  const project = {
    version: 1,
    id: "project-1",
    name: "Old",
    width: 1200,
    height: 630,
    background: "#fff",
    layers: [],
    assets: [{ id: "asset-1", name: "a.png", mime: "image/png", width: 2, height: 1 }],
  };
  const contents = unpack(
    zipSync({
      "project.json": strToU8(JSON.stringify(project)),
      "assets/asset-1": new Uint8Array([1, 2, 3]),
    }),
  );
  expect(contents.project).toMatchObject({ ...project, fonts: [] });
  expect([...contents.assets]).toEqual([["asset-1", new Uint8Array([1, 2, 3])]]);
  expect(contents.fonts.size).toBe(0);
});
