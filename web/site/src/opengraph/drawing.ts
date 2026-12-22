import type * as Fabric from "fabric";
import type { FabricObject } from "fabric";

import type { ImageLayer, Layer, LayerPatch, Project } from "./model.ts";
import { loadFonts, loadImage } from "./storage.ts";

/** A canvas's layers as Fabric objects, for the editor's stage and for the exported PNG. */

export type FabricModule = typeof Fabric;

/** What a layer waits for before it can be drawn: its image, or its text's font. */
export type Source = HTMLImageElement | "ready" | undefined;

/** Loads what a layer needs. `undefined` is an image this browser doesn't have. */
export const loadSource = async (layer: Layer): Promise<Source> => {
  if (layer.type === "image") {
    return loadImage(layer.assetId);
  }
  if (layer.type === "text") {
    // Canvas text doesn't wait for web fonts: drawn before its face and the subsets its
    // characters need have loaded, it stays in a fallback font.
    await document.fonts
      .load(`${layer.fontWeight} ${layer.fontSize}px "${layer.fontFamily}"`, layer.text)
      .catch(() => undefined);
  }
  return "ready";
};

/** Whether a drawn layer can take another's look, or needs an object of another kind. */
export const isSameKind = (left: Layer, right: Layer): boolean =>
  left.type === right.type &&
  (left.type !== "shape" || right.type !== "shape" || left.geometry === right.geometry) &&
  (left.type !== "image" || right.type !== "image" || left.assetId === right.assetId);

/** An image inside its layer's box: whole and centered, or filling it with the overflow cropped. */
const fitted = (layer: ImageLayer, image: HTMLImageElement) => {
  const { naturalWidth, naturalHeight } = image;
  const across = layer.width / naturalWidth;
  const down = layer.height / naturalHeight;
  const scale = layer.fit === "cover" ? Math.max(across, down) : Math.min(across, down);
  const width = Math.min(naturalWidth, layer.width / scale);
  const height = Math.min(naturalHeight, layer.height / scale);
  return {
    left: layer.x + (layer.width - width * scale) / 2,
    top: layer.y + (layer.height - height * scale) / 2,
    width,
    height,
    cropX: (naturalWidth - width) / 2,
    cropY: (naturalHeight - height) / 2,
    scaleX: scale,
    scaleY: scale,
  };
};

const optionsOf = (layer: Layer, source: Source) => {
  const shared = {
    left: layer.x,
    top: layer.y,
    originX: "left",
    originY: "top",
    angle: layer.rotation,
    opacity: layer.opacity,
    visible: layer.visible,
    scaleX: 1,
    scaleY: 1,
    strokeWidth: 0,
    selectable: !layer.locked,
    evented: !layer.locked,
    lockScalingFlip: true,
    lockSkewingX: true,
    lockSkewingY: true,
  } as const;
  switch (layer.type) {
    case "text":
      return {
        ...shared,
        text: layer.text,
        width: layer.width,
        fill: layer.fill,
        fontFamily: layer.fontFamily,
        fontSize: layer.fontSize,
        fontWeight: layer.fontWeight,
        textAlign: layer.textAlign,
      };
    case "shape":
      return layer.geometry === "circle"
        ? { ...shared, fill: layer.fill, rx: layer.width / 2, ry: layer.height / 2 }
        : {
            ...shared,
            fill: layer.fill,
            width: layer.width,
            height: layer.height,
            rx: layer.cornerRadius,
            ry: layer.cornerRadius,
          };
    case "image":
      return source instanceof HTMLImageElement ? { ...shared, ...fitted(layer, source) } : shared;
  }
};

/** Draws a layer, or nothing when its image is missing. */
export const createObject = (
  fabric: FabricModule,
  layer: Layer,
  source: Source,
): FabricObject | undefined => {
  const options = optionsOf(layer, source);
  switch (layer.type) {
    case "text": {
      const text = new fabric.Textbox(layer.text, options);
      // Its height follows from the text, so there is nothing to drag there.
      text.setControlsVisibility({ mt: false, mb: false });
      return text;
    }
    case "shape":
      return layer.geometry === "circle" ? new fabric.Ellipse(options) : new fabric.Rect(options);
    case "image":
      return source instanceof HTMLImageElement
        ? new fabric.FabricImage(source, options)
        : undefined;
  }
};

/** Gives an object the look of `layer`, which is of the kind it was drawn for. */
export const updateObject = (object: FabricObject, layer: Layer, source: Source): void => {
  object.set(optionsOf(layer, source));
  object.setCoords();
};

const rounded = (value: number) => Math.round(value * 100) / 100;

/** What dragging, resizing or turning an object changed of its layer. */
export const patchOf = (object: FabricObject, layer: Layer): LayerPatch => ({
  x: rounded(object.left),
  y: rounded(object.top),
  rotation: rounded(object.angle),
  width: Math.max(1, rounded(object.width * object.scaleX)),
  height: Math.max(1, rounded(object.height * object.scaleY)),
  ...(layer.type === "text"
    ? { fontSize: Math.max(1, rounded(layer.fontSize * object.scaleY)) }
    : null),
});

/** The canvas as a PNG at its own size, whatever the screen's pixel ratio. */
export const renderPng = async (project: Project): Promise<Blob> => {
  const fabric = await import("fabric");
  await loadFonts(project.fonts);
  const canvas = new fabric.StaticCanvas(undefined, {
    width: project.width,
    height: project.height,
    backgroundColor: project.background,
    enableRetinaScaling: false,
    renderOnAddRemove: false,
  });
  try {
    for (const layer of project.layers) {
      const object = createObject(fabric, layer, await loadSource(layer));
      if (object !== undefined) {
        canvas.add(object);
      }
    }
    canvas.renderAll();
    const blob = await canvas.toBlob({
      format: "png",
      multiplier: 1,
      enableRetinaScaling: false,
    });
    if (blob === null) {
      throw new Error("The browser could not encode the canvas");
    }
    return blob;
  } finally {
    await canvas.dispose();
  }
};
