import { Effect, Schema } from "effect";

/**
 * An OpenGraph canvas as this browser stores it and an `.ogproj` file carries it. Canvases saved
 * by the site's earlier versions decode with these schemas, so a change here must still read them.
 */

const Name = Schema.String.check(Schema.isMinLength(1));
const Positive = Schema.Finite.check(Schema.isGreaterThan(0));
const Weight = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(100),
  Schema.isLessThanOrEqualTo(900),
);

const layerFields = {
  id: Name,
  name: Name,
  visible: Schema.Boolean,
  locked: Schema.Boolean,
  x: Schema.Finite,
  y: Schema.Finite,
  width: Positive,
  height: Positive,
  rotation: Schema.Finite,
  opacity: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(1)),
};

const textFields = {
  text: Schema.String,
  fontFamily: Name,
  fontSize: Positive,
  fontWeight: Weight,
  fill: Name,
  textAlign: Schema.Literals(["left", "center", "right"]),
};

const shapeFields = {
  geometry: Schema.Literals(["rectangle", "circle"]),
  fill: Name,
  cornerRadius: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
};

const imageFields = { fit: Schema.Literals(["cover", "contain"]) };

/** The text wraps in `width`; its height follows from it, so `height` only records it. */
const TextLayer = Schema.Struct({ ...layerFields, type: Schema.Literal("text"), ...textFields });
export type TextLayer = typeof TextLayer.Type;

const ShapeLayer = Schema.Struct({ ...layerFields, type: Schema.Literal("shape"), ...shapeFields });
export type ShapeLayer = typeof ShapeLayer.Type;

const ImageLayer = Schema.Struct({
  ...layerFields,
  type: Schema.Literal("image"),
  assetId: Name,
  ...imageFields,
});
export type ImageLayer = typeof ImageLayer.Type;

export const Layer = Schema.Union([TextLayer, ShapeLayer, ImageLayer]);
export type Layer = typeof Layer.Type;

/** What an edit may change of a layer; `editor.ts` refuses a value its layer can't hold. */
export const LayerPatch = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  visible: Schema.optionalKey(Schema.Boolean),
  locked: Schema.optionalKey(Schema.Boolean),
  x: Schema.optionalKey(Schema.Finite),
  y: Schema.optionalKey(Schema.Finite),
  width: Schema.optionalKey(Schema.Finite),
  height: Schema.optionalKey(Schema.Finite),
  rotation: Schema.optionalKey(Schema.Finite),
  opacity: Schema.optionalKey(Schema.Finite),
  text: Schema.optionalKey(Schema.String),
  fontFamily: Schema.optionalKey(Schema.String),
  fontSize: Schema.optionalKey(Schema.Finite),
  fontWeight: Schema.optionalKey(Schema.Finite),
  fill: Schema.optionalKey(Schema.String),
  textAlign: Schema.optionalKey(textFields.textAlign),
  geometry: Schema.optionalKey(shapeFields.geometry),
  cornerRadius: Schema.optionalKey(Schema.Finite),
  fit: Schema.optionalKey(imageFields.fit),
});
export type LayerPatch = typeof LayerPatch.Type;

/** An image a canvas uses. Its bytes are stored apart, under the same id. */
export const Asset = Schema.Struct({
  id: Name,
  name: Name,
  mime: Name,
  width: Positive,
  height: Positive,
});
export type Asset = typeof Asset.Type;

/** A font added to a canvas. Its bytes are stored apart, under the same id. */
export const Font = Schema.Struct({
  id: Name,
  name: Name,
  family: Name,
  mime: Name,
  weight: Weight,
  style: Schema.Literals(["normal", "italic"]),
  variable: Schema.Boolean,
});
export type Font = typeof Font.Type;

export const Project = Schema.Struct({
  version: Schema.Literal(1),
  id: Name,
  name: Name,
  width: Positive,
  height: Positive,
  background: Name,
  layers: Schema.Array(Layer),
  assets: Schema.Array(Asset),
  // The first canvases were saved before fonts could be added.
  fonts: Schema.Array(Font).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
});
export type Project = typeof Project.Type;

/** The layer that fills the canvas: it stays at the bottom and takes the canvas's size. */
export const BACKGROUND = "background";

export const DEFAULT_NAME = "Untitled canvas";

/** The families the site serves itself (`/shared/fonts`). */
export const bundledFonts = ["Pretendard", "Zilla Slab", "Google Sans Code"] as const;

export const newText = (id: string): TextLayer => ({
  id,
  type: "text",
  name: "New text",
  visible: true,
  locked: false,
  x: 160,
  y: 180,
  width: 520,
  height: 80,
  rotation: 0,
  opacity: 1,
  text: "New text",
  fontFamily: "Pretendard",
  fontSize: 56,
  fontWeight: 600,
  fill: "#2f302c",
  textAlign: "left",
});

export const newShape = (id: string): ShapeLayer => ({
  id,
  type: "shape",
  name: "New shape",
  visible: true,
  locked: false,
  x: 260,
  y: 180,
  width: 180,
  height: 180,
  rotation: 0,
  opacity: 1,
  geometry: "rectangle",
  fill: "#a78bfa",
  cornerRadius: 16,
});

/** The canvas a new project starts from. */
export const newProject = (id: string, name: string): Project => ({
  version: 1,
  id,
  name,
  width: 1200,
  height: 630,
  background: "#f5f1ea",
  assets: [],
  fonts: [],
  layers: [
    {
      ...newShape(BACKGROUND),
      name: "Background",
      locked: true,
      x: 0,
      y: 0,
      width: 1200,
      height: 630,
      fill: "#f5f1ea",
      cornerRadius: 0,
    },
    {
      ...newShape("accent"),
      name: "Accent block",
      x: 108,
      y: 88,
      width: 190,
      height: 190,
      geometry: "circle",
      fill: "#d6ff48",
      cornerRadius: 0,
    },
    {
      ...newText("headline"),
      name: "Headline",
      x: 108,
      y: 300,
      width: 780,
      height: 215,
      text: "Make it\nunmistakable.",
      fontSize: 88,
    },
    {
      ...newText("supporting-copy"),
      name: "Supporting copy",
      x: 112,
      y: 530,
      width: 500,
      height: 36,
      text: "A visual workspace for the web.",
      fontSize: 22,
      fontWeight: 400,
      fill: "#6e665a",
    },
  ],
});

/** The first of "Untitled canvas", "Untitled canvas 2" and so on that no canvas has. */
export const unusedName = (names: ReadonlyArray<string>): string => {
  let name = DEFAULT_NAME;
  for (let count = 2; names.includes(name); count += 1) {
    name = `${DEFAULT_NAME} ${count}`;
  }
  return name;
};
