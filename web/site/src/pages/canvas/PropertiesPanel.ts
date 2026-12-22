import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Edit, backgroundOf } from "../../opengraph/editor.ts";
import { Font, Layer, Project, bundledFonts } from "../../opengraph/model.ts";
import type { ImageLayer, LayerPatch, ShapeLayer, TextLayer } from "../../opengraph/model.ts";

import { ColorInput, DraftField, LiveField, NumberInput, SelectInput } from "./controls.ts";

/** What can be set of the canvas and of its selected layer. */

const presets = [
  { label: "Open Graph", width: 1200, height: 630 },
  { label: "X card", width: 1200, height: 675 },
  { label: "YouTube", width: 1280, height: 720 },
  { label: "Square", width: 1080, height: 1080 },
  { label: "Story", width: 1080, height: 1920 },
  { label: "Wide", width: 1600, height: 900 },
] as const;

const weights = [
  ["400", "Regular"],
  ["500", "Medium"],
  ["600", "Semibold"],
  ["700", "Bold"],
  ["800", "Extra bold"],
] as const;

const FONT_TYPES = ".woff2,.woff,.ttf,.otf";

/** A font file the user chose, before it is added. */
export const NewFont = Schema.Struct({
  file: Schema.instanceOf(File),
  family: Schema.String,
  variable: Schema.Boolean,
  weight: Font.fields.weight,
  style: Font.fields.style,
});
type NewFont = typeof NewFont.Type;

const PropertiesMessage = UiSchema.TaggedEnum({
  Edited: { edit: Edit },
  ChoseFont: { file: Schema.instanceOf(File) },
  ChangedFont: { font: NewFont },
  AddedFont: { font: NewFont },
  CanceledFont: {},
});
type PropertiesMessage = typeof PropertiesMessage.Type;

const PropertiesEvents = UiSchema.TaggedEnum({
  Edited: { edit: Edit },
  AddedFont: { font: NewFont },
});

type H = Html.H<PropertiesMessage>;

const edited = (edit: Edit) => PropertiesMessage.Edited({ edit });
const settled = edited(Edit.Settled());

const familyOf = (file: string) =>
  file
    .replace(/\.(?:woff2?|ttf|otf)$/i, "")
    .replaceAll(/[-_]+/g, " ")
    .trim() || "Custom font";

/** Sets part of a layer; `isRunning` while the user is still at it, such as typing. */
const patch = (layer: Layer, change: LayerPatch, isRunning = false) =>
  edited(Edit.Patched({ id: layer.id, patch: change, isRunning }));

const canvasView = (h: H, scope: string, project: Project) => {
  const { width, height } = project;
  const side = (label: string, value: number, resized: (side: number) => Edit) =>
    NumberInput(h, {
      key: label,
      label,
      value,
      min: 100,
      max: 8000,
      onChange: (next) => edited(resized(next)),
    });
  return h.fieldset.class("canvas-group").children(
    h.legend.children("Canvas"),
    h.div
      .class("canvas-presets")
      .attrs({ role: "group", "aria-label": "Sizes" })
      .children(
        presets.map((preset) =>
          h.button
            .key(preset.label)
            .class("canvas-preset")
            .attrs({
              type: "button",
              "aria-pressed": `${preset.width === width && preset.height === height}`,
            })
            .on("click", edited(Edit.Resized({ width: preset.width, height: preset.height })))
            .children(
              h.span.children(preset.label),
              h.small.children(`${preset.width} × ${preset.height}`),
            ),
        ),
      ),
    side("Width", width, (next) => Edit.Resized({ width: next, height })),
    side("Height", height, (next) => Edit.Resized({ width, height: next })),
    h.div.class("col-span-full").children(
      ColorInput(h, {
        id: `${scope}-background`,
        label: "Background",
        value: backgroundOf(project),
        onChange: (fill) => edited(Edit.PaintedBackground({ fill })),
        onSettle: settled,
      }),
    ),
  );
};

const positionView = (h: H, layer: Layer) => {
  const field = (
    key: "x" | "y" | "width" | "height" | "rotation" | "opacity",
    label: string,
    range: { readonly min?: number; readonly max?: number; readonly step?: number } = {},
  ) =>
    NumberInput(h, {
      key,
      label,
      value: layer[key],
      ...range,
      onChange: (value, isRunning) => patch(layer, { [key]: value }, isRunning),
    });
  return h.fieldset.class("canvas-group").children(
    h.legend.children("Position and size"),
    field("x", "X"),
    field("y", "Y"),
    field("width", "Width", { min: 1 }),
    // A text's height follows from its words.
    layer.type !== "text" && field("height", "Height", { min: 1 }),
    field("rotation", "Rotation °"),
    field("opacity", "Opacity", { min: 0, max: 1, step: 0.05 }),
  );
};

const newFontView = (h: H, scope: string, font: NewFont) => {
  const change = (next: Partial<NewFont>) =>
    PropertiesMessage.ChangedFont({ font: { ...font, ...next } });
  return h.div.class("ui-card canvas-new-font").children(
    h.div.class("ui-field canvas-field").children(
      h.label.attr("for", `${scope}-family`).children("Family name"),
      DraftField(h, {
        key: "family",
        props: { id: `${scope}-family`, value: font.family, label: "Family name" },
        onEmit: {
          Committed: ({ text }) => change({ family: text.trim() || font.family }),
          Canceled: () => undefined,
        },
      }),
    ),
    h.label.class("ui-menu-check").children(
      h.input
        .attr("type", "checkbox")
        .checked(font.variable)
        .on("change", ({ checked }) => change({ variable: checked })),
      h.span.children("Variable: one file for every weight"),
    ),
    !font.variable &&
      SelectInput(h, {
        label: "Weight",
        value: String(font.weight),
        options: weights,
        onChange: (weight) => change({ weight: Number(weight) }),
      }),
    SelectInput(h, {
      label: "Style",
      value: font.style,
      options: [
        ["normal", "Normal"],
        ["italic", "Italic"],
      ],
      onChange: (style) => change({ style }),
    }),
    h.div
      .class("flex gap-2")
      .children(
        h.button
          .class("ui-button")
          .attrs({ type: "button", "data-variant": "primary", "data-size": "sm" })
          .on("click", PropertiesMessage.AddedFont({ font }))
          .children("Add font"),
        h.button
          .class("ui-button")
          .attrs({ type: "button", "data-size": "sm" })
          .on("click", PropertiesMessage.CanceledFont())
          .children("Cancel"),
      ),
  );
};

const textView = (
  h: H,
  scope: string,
  project: Project,
  layer: TextLayer,
  newFont: NewFont | null,
) => {
  const families = new Set<string>([
    ...bundledFonts,
    ...project.fonts.map((font) => font.family),
    layer.fontFamily,
  ]);
  const weight = String(layer.fontWeight);
  return h.fieldset.class("canvas-group").children(
    h.legend.children("Text"),
    h.label.class("ui-field col-span-full").children(
      h.span.children("Content"),
      LiveField(h, {
        key: "content",
        props: { kind: "text", value: layer.text },
        onEmit: {
          Typed: ({ text }) => patch(layer, { text }, true),
          Finished: () => settled,
        },
      }),
    ),
    h.div.class("col-span-full").children(
      SelectInput(h, {
        label: "Font",
        value: layer.fontFamily,
        options: [...families].map((family) => [family, family] as const),
        onChange: (fontFamily) => patch(layer, { fontFamily }),
      }),
    ),
    h.div.class("col-span-full").children(
      newFont === null
        ? h.label
            .class("ui-button canvas-file")
            .attr("data-size", "sm")
            .children(
              h.input
                .class("sr-only")
                .attrs({ type: "file", accept: FONT_TYPES })
                .value("")
                .on("change", ({ files: [file] }) =>
                  file === undefined ? undefined : PropertiesMessage.ChoseFont({ file }),
                ),
              "Add a font file…",
            )
        : newFontView(h, scope, newFont),
    ),
    NumberInput(h, {
      key: "size",
      label: "Size",
      value: layer.fontSize,
      min: 1,
      onChange: (fontSize, isRunning) => patch(layer, { fontSize }, isRunning),
    }),
    SelectInput(h, {
      label: "Weight",
      value: weight,
      options: weights.some(([value]) => value === weight)
        ? weights
        : [...weights, [weight, weight]],
      onChange: (next) => patch(layer, { fontWeight: Number(next) }),
    }),
    h.div.class("col-span-full").children(
      ColorInput(h, {
        id: `${scope}-fill`,
        label: "Color",
        value: layer.fill,
        onChange: (fill) => patch(layer, { fill }, true),
        onSettle: settled,
      }),
    ),
    h.div
      .class("ui-menu-segments col-span-full")
      .attrs({ role: "group", "aria-label": "Alignment" })
      .children(
        (["left", "center", "right"] as const).map((textAlign) =>
          h.button
            .key(textAlign)
            .class("ui-segment capitalize")
            .attrs({ type: "button", "aria-pressed": `${layer.textAlign === textAlign}` })
            .on("click", patch(layer, { textAlign }))
            .children(textAlign),
        ),
      ),
  );
};

const shapeView = (h: H, scope: string, layer: ShapeLayer) =>
  h.fieldset.class("canvas-group").children(
    h.legend.children("Shape"),
    SelectInput(h, {
      label: "Kind",
      value: layer.geometry,
      options: [
        ["rectangle", "Rectangle"],
        ["circle", "Ellipse"],
      ],
      onChange: (geometry) => patch(layer, { geometry }),
    }),
    layer.geometry === "rectangle" &&
      NumberInput(h, {
        key: "radius",
        label: "Corner radius",
        value: layer.cornerRadius,
        min: 0,
        onChange: (cornerRadius, isRunning) => patch(layer, { cornerRadius }, isRunning),
      }),
    h.div.class("col-span-full").children(
      ColorInput(h, {
        id: `${scope}-fill`,
        label: "Fill",
        value: layer.fill,
        onChange: (fill) => patch(layer, { fill }, true),
        onSettle: settled,
      }),
    ),
  );

const imageView = (h: H, layer: ImageLayer) =>
  h.fieldset.class("canvas-group").children(
    h.legend.children("Image"),
    h.div.class("col-span-full").children(
      SelectInput(h, {
        label: "Fit",
        value: layer.fit,
        options: [
          ["contain", "Show the whole image"],
          ["cover", "Fill the box and crop"],
        ],
        onChange: (fit) => patch(layer, { fit }),
      }),
    ),
  );

export const PropertiesPanel = Html.component({
  name: "PropertiesPanel",
  props: Schema.Struct({
    /** Prefixes its element ids, so a canvas can show in several tabs at once. */
    scope: Schema.String,
    project: Project,
    layer: Schema.UndefinedOr(Layer),
  }),
  model: Schema.Struct({ font: Schema.NullOr(NewFont) }),
  message: PropertiesMessage,
  events: PropertiesEvents,
}).make({
  init: () => ({ font: null }),
  update: {
    Edited: ($, { edit }) => $.emit(PropertiesEvents.Edited({ edit })),
    ChoseFont: ($, { file }) =>
      $.set({
        font: { file, family: familyOf(file.name), variable: true, weight: 400, style: "normal" },
      }),
    ChangedFont: ($, { font }) => $.set({ font }),
    AddedFont: ($, { font }) => $.set({ font: null }).emit(PropertiesEvents.AddedFont({ font })),
    CanceledFont: ($) => $.set({ font: null }),
  },
  view: (h, model) => {
    const { scope, project, layer } = h.props;
    return h.section
      .class("canvas-panel canvas-properties")
      .attr("aria-label", "Properties")
      .children(
        canvasView(h, scope, project),
        // Keyed by the layer, so a half-typed value never lands on the next one picked.
        layer === undefined
          ? h.p.class("canvas-note").children("Select a layer to edit it.")
          : h.div
              .key(layer.id)
              .children(
                positionView(h, layer),
                layer.type === "text" && textView(h, scope, project, layer, model.font),
                layer.type === "shape" && shapeView(h, scope, layer),
                layer.type === "image" && imageView(h, layer),
              ),
      );
  },
});
