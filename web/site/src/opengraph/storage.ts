import { Dexie } from "dexie";
import type { EntityTable } from "dexie";
import { Option, Schema } from "effect";

import { Project, newProject, unusedName } from "./model.ts";
import type { Asset, Font } from "./model.ts";

/**
 * The canvases, images and fonts in this browser's IndexedDB. Only the browser loads this
 * module. The database's name, version and records are the ones the site's earlier versions
 * wrote, so their canvases open as they are.
 */

/** Earlier versions also kept the canvas they had open under this id, as a second copy. */
const LEGACY_ID = "local-project";

type ProjectRecord = { id: string; project: unknown; updatedAt: number };
type Stored = { blob: Blob; createdAt: number };
type StoredAsset = Asset & Stored;
type StoredFont = Font & Stored;

class CanvasDatabase extends Dexie {
  projects!: EntityTable<ProjectRecord, "id">;
  assets!: EntityTable<StoredAsset, "id">;
  fonts!: EntityTable<StoredFont, "id">;

  constructor() {
    super("opengraph");
    this.version(1).stores({ projects: "id, updatedAt", assets: "id, createdAt" });
    this.version(2).stores({
      projects: "id, updatedAt",
      assets: "id, createdAt",
      fonts: "id, createdAt",
    });
  }
}

const database = new CanvasDatabase();

export const createId = (prefix: string): string => `${prefix}-${crypto.randomUUID()}`;

const decodeProject = Schema.decodeUnknownOption(Project);

/** Every canvas that can be read, once each, and how many records could not be. */
const readProjects = async () => {
  const records = await database.projects.toArray();
  const ids = new Set(records.map((record) => record.id));
  const saved: Array<{ project: Project; updatedAt: number }> = [];
  let unreadable = 0;
  for (const { id, project: stored, updatedAt } of records) {
    const project = Option.getOrUndefined(decodeProject(stored));
    if (project === undefined) {
      unreadable += 1;
    } else if (id === project.id || !ids.has(project.id)) {
      saved.push({ project, updatedAt });
    }
  }
  return { saved, unreadable };
};

/** The saved canvases, last edited first. */
export const listCanvases = async () => {
  const { saved, unreadable } = await readProjects();
  return {
    canvases: saved
      .map(({ project, updatedAt }) => ({
        id: project.id,
        name: project.name,
        width: project.width,
        height: project.height,
        layers: project.layers.length,
        updatedAt,
      }))
      .toSorted((left, right) => right.updatedAt - left.updatedAt),
    unreadable,
  };
};

export const readCanvas = async (id: string): Promise<Project | undefined> => {
  const { saved } = await readProjects();
  return saved.find(({ project }) => project.id === id)?.project;
};

export const saveCanvas = async (project: Project): Promise<void> => {
  await database.projects.put({ id: project.id, project, updatedAt: Date.now() });
};

/** Saves a project as a new canvas, and gives its id. */
const addCanvas = async (project: Project): Promise<string> => {
  await saveCanvas(project);
  return project.id;
};

export const createCanvas = async (): Promise<string> => {
  const { saved } = await readProjects();
  const name = unusedName(saved.map(({ project }) => project.name));
  return addCanvas(newProject(createId("project"), name));
};

export const duplicateCanvas = async (id: string): Promise<string> => {
  const project = await readCanvas(id);
  if (project === undefined) {
    throw new Error(`No canvas ${id} to duplicate`);
  }
  return addCanvas({ ...project, id: createId("project"), name: `${project.name} copy` });
};

/**
 * Deletes a canvas, then the images and fonts no other canvas lists. While some record can't be
 * read, those all stay: it may be the one that uses them.
 */
export const deleteCanvas = (id: string): Promise<void> =>
  database.transaction("rw", [database.projects, database.assets, database.fonts], async () => {
    await database.projects.delete(id);
    const legacy = await database.projects.get(LEGACY_ID);
    if (Option.getOrUndefined(decodeProject(legacy?.project))?.id === id) {
      await database.projects.delete(LEGACY_ID);
    }
    const { saved, unreadable } = await readProjects();
    if (unreadable > 0) {
      return;
    }
    const used = new Set(
      saved.flatMap(({ project }) => [...project.assets, ...project.fonts].map((file) => file.id)),
    );
    const isUnused = (key: string) => !used.has(key);
    await database.assets.bulkDelete(
      (await database.assets.toCollection().primaryKeys()).filter(isUnused),
    );
    await database.fonts.bulkDelete(
      (await database.fonts.toCollection().primaryKeys()).filter(isUnused),
    );
  });

// FILES

const imageTypes: Readonly<Record<string, string>> = {
  avif: "image/avif",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
};
const fontTypes: Readonly<Record<string, string>> = {
  otf: "font/otf",
  ttf: "font/ttf",
  woff: "font/woff",
  woff2: "font/woff2",
};

/** A file's type among `types`, from its extension where the browser doesn't name one. */
const typeOf = (file: File, types: Readonly<Record<string, string>>): string | undefined =>
  Object.values(types).includes(file.type)
    ? file.type
    : types[file.name.split(".").at(-1)?.toLowerCase() ?? ""];

/** Decodes an image from its bytes; the element keeps them after the URL is gone. */
const decodeImage = async (blob: Blob): Promise<HTMLImageElement> => {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
};

/** Keeps an image file, and gives what a canvas records of it. */
export const saveImage = async (file: File): Promise<Asset> => {
  const mime = typeOf(file, imageTypes);
  if (mime === undefined) {
    throw new Error(`${file.name} is not an image a canvas can hold`);
  }
  // An SVG only decodes under its own type, which a file without one lacks.
  const blob = file.type === mime ? file : new Blob([file], { type: mime });
  const { naturalWidth: width, naturalHeight: height } = await decodeImage(blob);
  if (width <= 0 || height <= 0) {
    throw new Error(`${file.name} has no size`);
  }
  const asset = { id: createId("asset"), name: file.name || "Untitled image", mime, width, height };
  await database.assets.put({ ...asset, blob, createdAt: Date.now() });
  return asset;
};

const images = new Map<string, Promise<HTMLImageElement>>();

/** A canvas's image, decoded once, or `undefined` when this browser doesn't have it. */
export const loadImage = async (id: string): Promise<HTMLImageElement | undefined> => {
  const loaded = images.get(id);
  if (loaded !== undefined) {
    return loaded;
  }
  const stored = await database.assets.get(id);
  if (stored === undefined) {
    return undefined;
  }
  const image = decodeImage(stored.blob);
  images.set(id, image);
  try {
    return await image;
  } catch {
    images.delete(id);
    return undefined;
  }
};

export type FontOptions = Pick<Font, "family" | "weight" | "style" | "variable">;

const registered = new Map<string, Promise<void>>();

const registerFont = async (font: Font, blob: Blob): Promise<void> => {
  const face = new FontFace(font.family, await blob.arrayBuffer(), {
    style: font.style,
    weight: font.variable ? "100 900" : String(font.weight),
  });
  document.fonts.add(await face.load());
};

/** Keeps a font file once the browser has loaded it, and gives what a canvas records of it. */
export const saveFont = async (file: File, options: FontOptions): Promise<Font> => {
  const mime = typeOf(file, fontTypes);
  if (mime === undefined) {
    throw new Error(`${file.name} is not a font a canvas can hold`);
  }
  const font = { ...options, id: createId("font"), name: file.name || "Untitled font", mime };
  await registerFont(font, file);
  registered.set(font.id, Promise.resolve());
  await database.fonts.put({ ...font, blob: file, createdAt: Date.now() });
  return font;
};

const loadFont = async (font: Font): Promise<void> => {
  const stored = await database.fonts.get(font.id);
  if (stored !== undefined) {
    await registerFont(font, stored.blob);
  }
};

/** Makes a canvas's own fonts available to the page. One that fails leaves its text in another. */
export const loadFonts = async (fonts: ReadonlyArray<Font>): Promise<void> => {
  await Promise.allSettled(
    fonts.map((font) => {
      const loading = registered.get(font.id) ?? loadFont(font);
      registered.set(font.id, loading);
      return loading;
    }),
  );
};

// ARCHIVES

/** What an archive carries of a canvas: its project, and its files' bytes by id. */
export type Contents = Readonly<{
  project: Project;
  assets: ReadonlyMap<string, Uint8Array>;
  fonts: ReadonlyMap<string, Uint8Array>;
}>;

const bytesOf = async (
  files: ReadonlyArray<{ readonly id: string }>,
  read: (id: string) => Promise<Stored | undefined>,
): Promise<ReadonlyMap<string, Uint8Array>> => {
  const found = new Map<string, Uint8Array>();
  for (const { id } of files) {
    const stored = await read(id);
    if (stored !== undefined) {
      found.set(id, new Uint8Array(await stored.blob.arrayBuffer()));
    }
  }
  return found;
};

/** A canvas with its files, but not the images its layers no longer show. */
export const readContents = async (project: Project): Promise<Contents> => {
  const shown = new Set(
    project.layers.map((layer) => (layer.type === "image" ? layer.assetId : undefined)),
  );
  const assets = project.assets.filter((asset) => shown.has(asset.id));
  return {
    project: { ...project, assets },
    assets: await bytesOf(assets, (id) => database.assets.get(id)),
    fonts: await bytesOf(project.fonts, (id) => database.fonts.get(id)),
  };
};

/** Saves an archive's canvas and files. A canvas already here stays: this one takes a new id. */
export const importCanvas = async ({ project, assets, fonts }: Contents): Promise<string> => {
  const createdAt = Date.now();
  for (const asset of project.assets) {
    const bytes = assets.get(asset.id);
    if (bytes !== undefined) {
      const blob = new Blob([new Uint8Array(bytes)], { type: asset.mime });
      await database.assets.put({ ...asset, blob, createdAt });
    }
  }
  for (const font of project.fonts) {
    const bytes = fonts.get(font.id);
    if (bytes !== undefined) {
      const blob = new Blob([new Uint8Array(bytes)], { type: font.mime });
      await database.fonts.put({ ...font, blob, createdAt });
    }
  }
  const isTaken = (await readCanvas(project.id)) !== undefined;
  return addCanvas(isTaken ? { ...project, id: createId("project") } : project);
};
