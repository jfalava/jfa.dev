import { Equal, Schema } from "effect";
import { UiSchema } from "effect/ui";

import { Asset, BACKGROUND, Font, Layer, LayerPatch, newShape, newText } from "./model.ts";
import type { Project } from "./model.ts";

/** A canvas being edited: every change is an `Edit`, applied here without side effects. */

const HISTORY_LIMIT = 50;
const MIN_SIDE = 100;
const MAX_SIDE = 8000;

export type Editor = Readonly<{
  project: Project;
  selected: string | null;
  past: ReadonlyArray<Project>;
  future: ReadonlyArray<Project>;
  /**
   * The running change that further edits of the same kind join as one undo step, such as typing
   * in a layer or dragging in a colour picker.
   */
  running: string | null;
}>;

export const Edit = UiSchema.TaggedEnum({
  Selected: { id: Schema.NullOr(Schema.String) },
  /** `isRunning` joins this change to the one before it, until another edit or `Settled`. */
  Patched: { id: Schema.String, patch: LayerPatch, isRunning: Schema.Boolean },
  Settled: {},
  Renamed: { name: Schema.String },
  Resized: { width: Schema.Finite, height: Schema.Finite },
  PaintedBackground: { fill: Schema.String },
  AddedText: {},
  AddedShape: {},
  AddedImage: { asset: Asset },
  AddedFont: { font: Font },
  Duplicated: { id: Schema.String },
  Centered: { id: Schema.String },
  Removed: { id: Schema.String },
  /** Moves a layer to `to`, its place in `layers`, whose last layer is on top. */
  Reordered: { id: Schema.String, to: Schema.Int },
  /** The bulk edits below leave the background as it is. */
  ShowedAll: { isVisible: Schema.Boolean },
  LockedAll: { isLocked: Schema.Boolean },
  SortedByName: {},
  ReversedOrder: {},
  RemovedHidden: {},
  RemovedAll: {},
  Undid: {},
  Redid: {},
});
export type Edit = typeof Edit.Type;

export const openEditor = (project: Project): Editor => ({
  project,
  selected: project.layers.at(-1)?.id ?? null,
  past: [],
  future: [],
  running: null,
});

export const layerOf = (project: Project, id: string | null): Layer | undefined =>
  project.layers.find((layer) => layer.id === id);

/** The colour the canvas shows behind its layers: its background layer's, when it has one. */
export const backgroundOf = (project: Project): string => {
  const layer = layerOf(project, BACKGROUND);
  return layer?.type === "shape" ? layer.fill : project.background;
};

const isLayer = Schema.is(Layer);

const clampSide = (side: number) => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(side)));

/** `selected`, or none once its layer is gone. */
const heldBy = (project: Project, selected: string | null) =>
  layerOf(project, selected) === undefined ? null : selected;

/** The editor with a new undo step, or with `running`'s step carried on. */
const commit = (
  editor: Editor,
  change: Partial<Project>,
  { selected = editor.selected, running = null }: Partial<Editor> = {},
): Editor => {
  const project = { ...editor.project, ...change };
  return {
    project,
    selected: heldBy(project, selected),
    past:
      running !== null && running === editor.running
        ? editor.past
        : [...editor.past, editor.project].slice(-HISTORY_LIMIT),
    future: [],
    running,
  };
};

/** The layers but the background, passed through `change`, over the background. */
const changeOthers = (
  editor: Editor,
  change: (layers: ReadonlyArray<Layer>) => ReadonlyArray<Layer>,
): Editor => {
  const { layers } = editor.project;
  const next = [
    ...layers.filter((layer) => layer.id === BACKGROUND),
    ...change(layers.filter((layer) => layer.id !== BACKGROUND)),
  ];
  return next.length === layers.length && next.every((layer, index) => layer === layers[index])
    ? editor
    : commit(editor, { layers: next });
};

const patchLayer = (
  editor: Editor,
  id: string,
  patch: LayerPatch,
  running: string | null,
): Editor => {
  const layer = layerOf(editor.project, id);
  if (layer === undefined) {
    return editor;
  }
  const next = { ...layer, ...patch };
  return Equal.equals(next, layer) || !isLayer(next)
    ? editor
    : commit(
        editor,
        { layers: editor.project.layers.map((each) => (each === layer ? next : each)) },
        { running },
      );
};

const addLayer = (editor: Editor, layer: Layer, change: Partial<Project> = {}): Editor =>
  commit(editor, { ...change, layers: [...editor.project.layers, layer] }, { selected: layer.id });

/** Runs `change` on a layer that is there and not locked. */
const withUnlocked = (editor: Editor, id: string, change: (layer: Layer) => Editor): Editor => {
  const layer = layerOf(editor.project, id);
  return layer === undefined || layer.locked ? editor : change(layer);
};

const step = (editor: Editor, project: Project, history: Pick<Editor, "past" | "future">) => ({
  project,
  selected: heldBy(project, editor.selected),
  ...history,
  running: null,
});

/**
 * The editor after an edit, or the same editor when the edit changes nothing. `createId` names
 * the layers it adds.
 */
export const applyEdit = (
  editor: Editor,
  edit: Edit,
  createId: (prefix: string) => string,
): Editor => {
  const { project } = editor;
  return Edit.match(edit, {
    Selected: ({ id }) =>
      id === editor.selected ? editor : { ...editor, selected: heldBy(project, id), running: null },
    Patched: ({ id, patch, isRunning }) =>
      patchLayer(
        editor,
        id,
        patch,
        isRunning ? `${id}:${Object.keys(patch).toSorted().join()}` : null,
      ),
    Settled: () => (editor.running === null ? editor : { ...editor, running: null }),
    Renamed: ({ name }) => {
      const next = name.trim();
      return next === "" || next === project.name ? editor : commit(editor, { name: next });
    },
    Resized: (size) => {
      const width = clampSide(size.width);
      const height = clampSide(size.height);
      return width === project.width && height === project.height
        ? editor
        : commit(editor, {
            width,
            height,
            layers: project.layers.map((layer) =>
              layer.id === BACKGROUND ? { ...layer, x: 0, y: 0, width, height } : layer,
            ),
          });
    },
    PaintedBackground: ({ fill }) =>
      fill === "" || (fill === project.background && fill === backgroundOf(project))
        ? editor
        : commit(
            editor,
            {
              background: fill,
              layers: project.layers.map((layer) =>
                layer.id === BACKGROUND && layer.type === "shape" ? { ...layer, fill } : layer,
              ),
            },
            { running: "background" },
          ),
    AddedText: () => addLayer(editor, newText(createId("text"))),
    AddedShape: () => addLayer(editor, newShape(createId("geometry"))),
    AddedImage: ({ asset }) => {
      const scale = Math.min(720 / asset.width, 420 / asset.height, 1);
      const width = asset.width * scale;
      const height = asset.height * scale;
      return addLayer(
        editor,
        {
          id: createId("image"),
          type: "image",
          name: asset.name,
          visible: true,
          locked: false,
          x: (project.width - width) / 2,
          y: (project.height - height) / 2,
          width,
          height,
          rotation: 0,
          opacity: 1,
          assetId: asset.id,
          fit: "contain",
        },
        { assets: [...project.assets, asset] },
      );
    },
    AddedFont: ({ font }) => commit(editor, { fonts: [...project.fonts, font] }),
    Duplicated: ({ id }) =>
      withUnlocked(editor, id, (layer) =>
        addLayer(editor, {
          ...layer,
          id: createId(layer.type),
          name: `${layer.name} copy`,
          x: layer.x + 16,
          y: layer.y + 16,
        }),
      ),
    Centered: ({ id }) =>
      withUnlocked(editor, id, (layer) =>
        patchLayer(
          editor,
          id,
          {
            rotation: 0,
            x: (project.width - layer.width) / 2,
            y: (project.height - layer.height) / 2,
          },
          null,
        ),
      ),
    Removed: ({ id }) =>
      withUnlocked(editor, id, (removed) => {
        const layers = project.layers.filter((layer) => layer !== removed);
        return commit(
          editor,
          { layers },
          { selected: editor.selected === id ? (layers.at(-1)?.id ?? null) : editor.selected },
        );
      }),
    Reordered: ({ id, to }) =>
      changeOthers(editor, (layers) => {
        const moved = layers.find((layer) => layer.id === id);
        if (moved === undefined) {
          return layers;
        }
        const rest = layers.filter((layer) => layer !== moved);
        const offset = project.layers.length - layers.length;
        const at = Math.min(rest.length, Math.max(0, to - offset));
        return [...rest.slice(0, at), moved, ...rest.slice(at)];
      }),
    ShowedAll: ({ isVisible }) =>
      changeOthers(editor, (layers) =>
        layers.map((layer) =>
          layer.visible === isVisible ? layer : { ...layer, visible: isVisible },
        ),
      ),
    LockedAll: ({ isLocked }) =>
      changeOthers(editor, (layers) =>
        layers.map((layer) => (layer.locked === isLocked ? layer : { ...layer, locked: isLocked })),
      ),
    SortedByName: () =>
      changeOthers(editor, (layers) =>
        layers.toSorted((left, right) => left.name.localeCompare(right.name)),
      ),
    ReversedOrder: () => changeOthers(editor, (layers) => layers.toReversed()),
    RemovedHidden: () => changeOthers(editor, (layers) => layers.filter((layer) => layer.visible)),
    RemovedAll: () => changeOthers(editor, () => []),
    Undid: () => {
      const previous = editor.past.at(-1);
      return previous === undefined
        ? editor
        : step(editor, previous, {
            past: editor.past.slice(0, -1),
            future: [project, ...editor.future],
          });
    },
    Redid: () => {
      const [next, ...future] = editor.future;
      return next === undefined
        ? editor
        : step(editor, next, { past: [...editor.past, project], future });
    },
  });
};
