import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import type { Canvas, FabricObject, TPointerEvent } from "fabric";

import type * as Drawing from "./drawing.ts";
import { layerOf } from "./editor.ts";
import { LayerPatch, Project } from "./model.ts";
import type { Layer } from "./model.ts";
import type * as Storage from "./storage.ts";

/** The canvas on screen: Fabric draws the layers and reports what the pointer does to them. */

export const Tool = Schema.Literals(["select", "hand", "pipette"]);
export type Tool = typeof Tool.Type;

export const StageEvent = UiSchema.TaggedEnum({
  Selected: { id: Schema.NullOr(Schema.String) },
  /** Dragged, resized or turned. */
  Moved: { id: Schema.String, patch: LayerPatch },
  /** Typed into on the canvas. */
  Typed: { id: Schema.String, text: Schema.String },
  FinishedTyping: {},
  PickedColor: { color: Schema.String },
});
export type StageEvent = typeof StageEvent.Type;

const stageArgs = {
  project: Project,
  selected: Schema.NullOr(Schema.String),
  /** Screen pixels per canvas pixel. */
  scale: Schema.Finite,
  tool: Tool,
};
type StageArgs = Schema.Struct<typeof stageArgs>["Type"];

const cursors: Record<Tool, string> = {
  select: "default",
  hand: "grab",
  pipette: "crosshair",
};

const pointOf = (event: TPointerEvent) =>
  "clientX" in event ? { x: event.clientX, y: event.clientY } : undefined;

/** Dragging with the hand scrolls the element around the stage. */
const pan = (canvas: Canvas, scroller: Element, isHand: () => boolean) => {
  let from: { x: number; y: number; left: number; top: number } | undefined;
  canvas.on("mouse:down", ({ e }) => {
    const point = pointOf(e);
    if (isHand() && point !== undefined) {
      from = { ...point, left: scroller.scrollLeft, top: scroller.scrollTop };
      canvas.setCursor("grabbing");
    }
  });
  canvas.on("mouse:move", ({ e }) => {
    const point = pointOf(e);
    if (from !== undefined && point !== undefined) {
      canvas.setCursor("grabbing");
      scroller.scrollTo(from.left + from.x - point.x, from.top + from.y - point.y);
    }
  });
  canvas.on("mouse:up", () => {
    from = undefined;
  });
};

/** The colour drawn under the pointer. */
const colorAt = (canvas: Canvas, event: TPointerEvent): string => {
  const { x, y } = canvas.getViewportPoint(event);
  const ratio = canvas.getRetinaScaling();
  const [red = 0, green = 0, blue = 0] = canvas
    .getContext()
    .getImageData(Math.floor(x * ratio), Math.floor(y * ratio), 1, 1).data;
  return `#${[red, green, blue].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
};

const createStage = (
  fabric: Drawing.FabricModule,
  drawing: typeof Drawing,
  storage: typeof Storage,
  host: HTMLElement,
  emit: (event: StageEvent) => void,
) => {
  const element = document.createElement("canvas");
  host.replaceChildren(element);
  const canvas = new fabric.Canvas(element, {
    preserveObjectStacking: true,
    renderOnAddRemove: false,
    // One layer at a time: the panels edit a single layer.
    selection: false,
    selectionKey: null,
  });
  const drawn = new Map<string, { layer: Layer; object: FabricObject }>();
  let tool: Tool = "select";
  /** Set while the stage itself changes the selection, which must not come back as an edit. */
  let isSyncing = false;
  /** What was typed on the canvas and has not come back as a change to the project yet. */
  let typed: ReadonlyArray<string> = [];

  const entryOf = (object: FabricObject | undefined) =>
    [...drawn].find(([, held]) => held.object === object);

  const reportSelection = () => {
    if (!isSyncing) {
      emit(StageEvent.Selected({ id: entryOf(canvas.getActiveObject())?.[0] ?? null }));
    }
  };
  canvas.on("selection:created", reportSelection);
  canvas.on("selection:updated", reportSelection);
  canvas.on("selection:cleared", reportSelection);
  canvas.on("object:modified", ({ target }) => {
    const entry = entryOf(target);
    if (entry !== undefined) {
      const [id, { layer }] = entry;
      emit(StageEvent.Moved({ id, patch: drawing.patchOf(target, layer) }));
    }
  });
  canvas.on("text:changed", ({ target }) => {
    const entry = entryOf(target);
    if (entry !== undefined) {
      typed = [...typed, target.text];
      emit(StageEvent.Typed({ id: entry[0], text: target.text }));
    }
  });
  canvas.on("text:editing:exited", () => {
    typed = [];
    emit(StageEvent.FinishedTyping());
  });
  canvas.on("mouse:down", ({ e }) => {
    if (tool === "pipette") {
      emit(StageEvent.PickedColor({ color: colorAt(canvas, e) }));
    }
  });
  const scroller = host.closest("[data-stage]") ?? host;
  pan(canvas, scroller, () => tool === "hand");

  /** A changed layer as its object must show it, which may be being typed into. */
  const whileTyping = (object: FabricObject, layer: Layer): Layer => {
    if (!(object instanceof fabric.IText) || !object.isEditing || layer.type !== "text") {
      return layer;
    }
    const echo = typed.lastIndexOf(layer.text);
    if (echo !== -1) {
      // What was typed since stays: its own change is on the way.
      typed = typed.slice(echo + 1);
      return { ...layer, text: object.text };
    }
    // The text changed elsewhere, such as by an undo.
    if (object.text !== layer.text) {
      object.exitEditing();
    }
    return layer;
  };

  const sync = async (args: StageArgs) => {
    const { project, selected, scale } = args;
    await storage.loadFonts(project.fonts);
    // Everything that waits comes first, so the canvas never shows half a change.
    const sources = new Map(
      await Promise.all(
        project.layers
          .filter((layer) => drawn.get(layer.id)?.layer !== layer)
          .map(async (layer) => [layer.id, await drawing.loadSource(layer)] as const),
      ),
    );
    isSyncing = true;
    for (const layer of project.layers) {
      const held = drawn.get(layer.id);
      const source = sources.get(layer.id);
      if (held?.layer === layer) {
        continue;
      }
      if (held !== undefined && drawing.isSameKind(held.layer, layer)) {
        const { object } = held;
        drawing.updateObject(object, whileTyping(object, layer), source);
        held.layer = layer;
        continue;
      }
      if (held !== undefined) {
        canvas.remove(held.object);
        drawn.delete(layer.id);
      }
      const object = drawing.createObject(fabric, layer, source);
      if (object !== undefined) {
        canvas.add(object);
        drawn.set(layer.id, { layer, object });
      }
    }
    for (const [id, { object }] of drawn) {
      if (layerOf(project, id) === undefined) {
        canvas.remove(object);
        drawn.delete(id);
      }
    }
    for (const [index, layer] of project.layers.filter(({ id }) => drawn.has(id)).entries()) {
      const held = drawn.get(layer.id);
      if (held !== undefined) {
        canvas.moveObjectTo(held.object, index);
      }
    }

    const size = {
      width: Math.round(project.width * scale),
      height: Math.round(project.height * scale),
    };
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.setDimensions(size);
    }
    const zoomed = scale / canvas.getZoom();
    canvas.setZoom(scale);
    if (zoomed !== 1) {
      // What was in the middle of the stage stays there.
      const { scrollLeft, scrollTop, clientWidth, clientHeight } = scroller;
      scroller.scrollTo(
        (scrollLeft + clientWidth / 2) * zoomed - clientWidth / 2,
        (scrollTop + clientHeight / 2) * zoomed - clientHeight / 2,
      );
    }
    canvas.backgroundColor = project.background;

    if (tool !== args.tool) {
      tool = args.tool;
      canvas.skipTargetFind = tool !== "select";
      canvas.defaultCursor = cursors[tool];
      canvas.setCursor(cursors[tool]);
    }
    const layer = layerOf(project, selected);
    const active =
      layer === undefined || layer.locked || !layer.visible || tool !== "select"
        ? undefined
        : drawn.get(layer.id)?.object;
    if (active === undefined) {
      canvas.discardActiveObject();
    } else if (active !== canvas.getActiveObject()) {
      canvas.setActiveObject(active);
    }
    isSyncing = false;
    canvas.requestRenderAll();
  };

  return { sync, dispose: () => canvas.dispose() };
};

/** Draws the canvas in an empty element, inside the `[data-stage]` element that scrolls it. */
export const Stage = Mount.makeStream(
  "opengraph/Stage",
  { args: stageArgs },
  (node: HTMLElement, _args, changes) =>
    Stream.callback<StageEvent>(
      Effect.fnUntraced(function* (queue) {
        // Only the browser runs a Mount, so the server never loads Fabric or the database.
        const [fabric, drawing, storage] = yield* Effect.promise(() =>
          Promise.all([import("fabric"), import("./drawing.ts"), import("./storage.ts")]),
        );
        const stage = yield* Effect.acquireRelease(
          Effect.sync(() =>
            createStage(fabric, drawing, storage, node, (event) => {
              Queue.offerUnsafe(queue, event);
            }),
          ),
          ({ dispose }) => Effect.promise(dispose),
        );
        yield* Stream.runForEach(changes, (args) => Effect.promise(() => stage.sync(args))).pipe(
          Effect.forkScoped,
        );
      }),
    ),
);

export const BoxSize = Schema.Struct({ width: Schema.Finite, height: Schema.Finite });

/** Reports an element's size as it changes, but not while it is hidden with its tab. */
export const Measure = Mount.makeStream("opengraph/Measure", {}, (node: HTMLElement) =>
  Stream.callback<typeof BoxSize.Type>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new ResizeObserver(() => {
          const { clientWidth: width, clientHeight: height } = node;
          if (width > 0 && height > 0) {
            Queue.offerUnsafe(queue, { width, height });
          }
        });
        observer.observe(node);
        return observer;
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    ),
  ),
);
