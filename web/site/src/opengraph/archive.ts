import { Schema } from "effect";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { Project } from "./model.ts";
import type { Contents } from "./storage.ts";

/**
 * An `.ogproj` file: a zip of the canvas as `project.json`, with each image's bytes at
 * `assets/<id>` and each font's at `fonts/<id>`.
 */

const decodeProject = Schema.decodeUnknownSync(Schema.fromJsonString(Project));

export const pack = ({ project, assets, fonts }: Contents): Uint8Array<ArrayBuffer> =>
  zipSync({
    "project.json": strToU8(JSON.stringify(project, null, 2)),
    ...Object.fromEntries([...assets].map(([id, bytes]) => [`assets/${id}`, bytes])),
    ...Object.fromEntries([...fonts].map(([id, bytes]) => [`fonts/${id}`, bytes])),
  });

/** Throws when the file is not an archive of a canvas. */
export const unpack = (archive: Uint8Array): Contents => {
  const files = unzipSync(archive);
  const project = files["project.json"];
  if (project === undefined) {
    throw new Error("The archive has no project.json");
  }
  const under = (folder: string) =>
    new Map(
      Object.entries(files).flatMap(([path, bytes]) =>
        path.startsWith(folder) ? [[path.slice(folder.length), bytes] as const] : [],
      ),
    );
  return {
    project: decodeProject(strFromU8(project)),
    assets: under("assets/"),
    fonts: under("fonts/"),
  };
};
