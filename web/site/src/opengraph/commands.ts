import { Effect, Layer, Schema } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { Command, UiAtom } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";

import { GetCanvases } from "../data.ts";

import { Edit, applyEdit, openEditor } from "./editor.ts";
import type { Editor } from "./editor.ts";
import { Font, Project } from "./model.ts";

/**
 * The canvases open in this page and the work on them. The tabs that show one canvas read the
 * same editor, so they share its layers, selection and undo steps, and every edit is saved as
 * it happens. The editor stays when its last tab closes, with its undo steps.
 *
 * The app's root provides the AtomRegistry that holds the editors. A page whose own Layer
 * provided it would fail whenever it rendered before that Layer was built.
 *
 * The storage and Fabric load on first use, in the browser alone.
 */

const storage = () => import("./storage.ts");

export type Opened =
  | Readonly<{ _tag: "Loading" | "Missing" | "Failed" }>
  | Readonly<{ _tag: "Open"; editor: Editor }>;

const openedCanvas = Atom.family((_id: string) =>
  Atom.make<Opened>({ _tag: "Loading" }).pipe(Atom.keepAlive),
);

export const OpenedCanvas = UiAtom.family(openedCanvas, { name: "OpenedCanvas" });

const editorOf = (registry: AtomRegistry.AtomRegistry, id: string): Editor | undefined => {
  const opened = registry.get(openedCanvas(id));
  return opened._tag === "Open" ? opened.editor : undefined;
};

/** Applies an edit to an open canvas and saves what it changed. */
const edit = async (
  registry: AtomRegistry.AtomRegistry,
  id: string,
  change: Edit,
): Promise<void> => {
  const { createId, saveCanvas } = await storage();
  const before = editorOf(registry, id);
  if (before === undefined) {
    return;
  }
  const after = applyEdit(before, change, createId);
  if (after === before) {
    return;
  }
  registry.set(openedCanvas(id), { _tag: "Open", editor: after });
  if (after.project !== before.project) {
    await saveCanvas(after.project);
  }
};

/** Runs browser work whose failure the page reports in its own words. */
const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: () => "failed" as const });

const Failed = Schema.Literal("failed");

/** Reads a canvas into its shared editor, unless a tab has it open already. */
export class OpenCanvas extends Command.Service<OpenCanvas>()("opengraph/OpenCanvas", {
  args: { id: Schema.String },
  success: Schema.Void,
}) {}

/** Edits a canvas. Fails when the change could not be saved; the page still shows it. */
export class EditCanvas extends Command.Service<EditCanvas>()("opengraph/EditCanvas", {
  args: { id: Schema.String, edit: Edit },
  success: Schema.Void,
  error: Failed,
  // The list and the tabs show the canvas's name.
  invalidates: (args) =>
    ["Renamed", "Undid", "Redid"].includes(args.edit._tag) ? [GetCanvases] : [],
}) {}

/** Each of these saves a new canvas and gives its id. */
export class CreateCanvas extends Command.Service<CreateCanvas>()("opengraph/CreateCanvas", {
  args: {},
  success: Schema.String,
  error: Failed,
  invalidates: () => [GetCanvases],
}) {}

export class DuplicateCanvas extends Command.Service<DuplicateCanvas>()(
  "opengraph/DuplicateCanvas",
  {
    args: { id: Schema.String },
    success: Schema.String,
    error: Failed,
    invalidates: () => [GetCanvases],
  },
) {}

export class ImportCanvas extends Command.Service<ImportCanvas>()("opengraph/ImportCanvas", {
  args: { file: Schema.instanceOf(File) },
  success: Schema.String,
  error: Failed,
  invalidates: () => [GetCanvases],
}) {}

export class DeleteCanvas extends Command.Service<DeleteCanvas>()("opengraph/DeleteCanvas", {
  args: { id: Schema.String },
  success: Schema.Void,
  error: Failed,
  invalidates: () => [GetCanvases],
}) {}

/** Adds image files as layers, and gives how many could not be read. */
export class AddImages extends Command.Service<AddImages>()("opengraph/AddImages", {
  args: { id: Schema.String, files: Schema.Array(Schema.instanceOf(File)) },
  success: Schema.Struct({ skipped: Schema.Int }),
  error: Failed,
}) {}

/** Adds a font file to a canvas and sets the text layer in it. */
export class AddFont extends Command.Service<AddFont>()("opengraph/AddFont", {
  args: {
    id: Schema.String,
    layer: Schema.String,
    file: Schema.instanceOf(File),
    options: Schema.Struct({
      family: Font.fields.family,
      weight: Font.fields.weight,
      style: Font.fields.style,
      variable: Font.fields.variable,
    }),
  },
  success: Schema.Void,
  error: Failed,
}) {}

export const ExportFormat = Schema.Literals(["png", "ogproj"]);
export type ExportFormat = typeof ExportFormat.Type;

/** Downloads a canvas as an image, or as a file to import again. */
export class ExportCanvas extends Command.Service<ExportCanvas>()("opengraph/ExportCanvas", {
  args: { project: Project, format: ExportFormat },
  success: Schema.Void,
  error: Failed,
}) {}

const fileNameOf = (project: Project, format: ExportFormat): string => {
  const name = project.name.replaceAll(/[^\p{Letter}\p{Number}]+/gu, "-").replaceAll(/^-|-$/g, "");
  return `${name || "untitled-canvas"}.${format}`;
};

const exportFile = async (project: Project, format: ExportFormat): Promise<File> => {
  const name = fileNameOf(project, format);
  if (format === "png") {
    const { renderPng } = await import("./drawing.ts");
    return new File([await renderPng(project)], name, { type: "image/png" });
  }
  const [{ pack }, { readContents }] = await Promise.all([import("./archive.ts"), storage()]);
  return new File([pack(await readContents(project))], name, { type: "application/zip" });
};

export const openGraphLayer = Layer.unwrap(
  Effect.map(AtomRegistry.AtomRegistry, (registry) =>
    Layer.mergeAll(
      OpenCanvas.toLayer(({ id }) =>
        Effect.promise(async () => {
          if (editorOf(registry, id) !== undefined) {
            return;
          }
          const opened = await storage()
            .then(({ readCanvas }) => readCanvas(id))
            .then(
              (project): Opened =>
                project === undefined
                  ? { _tag: "Missing" }
                  : { _tag: "Open", editor: openEditor(project) },
              (): Opened => ({ _tag: "Failed" }),
            );
          // Another tab may have opened it, and edited it, meanwhile.
          if (editorOf(registry, id) === undefined) {
            registry.set(openedCanvas(id), opened);
          }
        }),
      ),
      EditCanvas.toLayer(({ id, edit: change }) => attempt(() => edit(registry, id, change))),
      CreateCanvas.toLayer(() => attempt(async () => (await storage()).createCanvas())),
      DuplicateCanvas.toLayer(({ id }) =>
        attempt(async () => (await storage()).duplicateCanvas(id)),
      ),
      ImportCanvas.toLayer(({ file }) =>
        attempt(async () => {
          const [{ unpack }, { importCanvas }] = await Promise.all([
            import("./archive.ts"),
            storage(),
          ]);
          return importCanvas(unpack(new Uint8Array(await file.arrayBuffer())));
        }),
      ),
      DeleteCanvas.toLayer(({ id }) =>
        attempt(async () => {
          await (await storage()).deleteCanvas(id);
          // A tab that still shows it must not save it back.
          registry.set(openedCanvas(id), { _tag: "Missing" });
        }),
      ),
      AddImages.toLayer(({ id, files }) =>
        attempt(async () => {
          const { saveImage } = await storage();
          let skipped = 0;
          for (const file of files) {
            const asset = await saveImage(file).catch(() => undefined);
            if (asset === undefined) {
              skipped += 1;
            } else {
              await edit(registry, id, Edit.AddedImage({ asset }));
            }
          }
          return { skipped };
        }),
      ),
      AddFont.toLayer(({ id, layer, file, options }) =>
        attempt(async () => {
          const font = await (await storage()).saveFont(file, options);
          await edit(registry, id, Edit.AddedFont({ font }));
          await edit(
            registry,
            id,
            Edit.Patched({ id: layer, patch: { fontFamily: font.family }, isRunning: false }),
          );
        }),
      ),
      ExportCanvas.toLayer(({ project, format }) =>
        attempt(() => exportFile(project, format)).pipe(Effect.flatMap(HtmlFiles.download)),
      ),
    ),
  ),
);
