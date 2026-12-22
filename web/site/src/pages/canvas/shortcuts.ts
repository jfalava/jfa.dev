import * as Hotkeys from "@jfalava/ui-effect-ui/hotkeys";
import type { HotkeyChord } from "@jfalava/ui-effect-ui/hotkeys";
import { Schema } from "effect";

/**
 * The editor's keyboard shortcuts, close to Photoshop's. They act in the focused tab alone, and
 * leave Ctrl+Alt (Ctrl+⌘ on macOS), ⌘K and / to the shell.
 */

export const CanvasAction = Schema.Literals([
  "select",
  "hand",
  "pipette",
  "text",
  "shape",
  "image",
  "undo",
  "redo",
  "duplicate",
  "remove",
  "rename",
  "center",
  "visibility",
  "create",
  "import",
  "project",
  "png",
  "zoomIn",
  "zoomOut",
  "zoomFit",
  "help",
]);
export type CanvasAction = typeof CanvasAction.Type;

type Shortcut = Readonly<{
  label: string;
  /** Chords matched by the key's place, as letters and Alt need; the first is the one shown. */
  chords?: readonly [HotkeyChord, ...ReadonlyArray<HotkeyChord>];
  /** Characters, matched however the keyboard's layout types them. */
  characters?: readonly [string, ...ReadonlyArray<string>];
  /** The characters are typed with Ctrl, or ⌘ on macOS. */
  mod?: boolean;
}>;

const shortcuts: Record<CanvasAction, Shortcut> = {
  select: { label: "Move and select", chords: ["V"] },
  hand: { label: "Drag the view", chords: ["H"] },
  pipette: { label: "Pick a color for the layer", chords: ["I"] },
  text: { label: "Add text", chords: ["T"] },
  shape: { label: "Add a shape", chords: ["U"] },
  image: { label: "Add images", chords: ["P"] },
  undo: { label: "Undo", chords: ["Mod+Z"] },
  redo: { label: "Redo", chords: ["Mod+Shift+Z", "Mod+Y"] },
  duplicate: { label: "Duplicate the layer", chords: ["Mod+J"] },
  remove: { label: "Delete the layer", chords: ["Delete", "Backspace"] },
  rename: { label: "Rename the layer", chords: ["F2"] },
  center: { label: "Center the layer", chords: ["Alt+R"] },
  visibility: { label: "Show or hide the layer", characters: [","] },
  create: { label: "New canvas", chords: ["Alt+N"] },
  import: { label: "Import a project file", chords: ["Alt+O"] },
  project: { label: "Export a project file", chords: ["Alt+S"] },
  png: { label: "Export a PNG", chords: ["Alt+Shift+S"] },
  zoomIn: { label: "Zoom in", characters: ["+", "="], mod: true },
  zoomOut: { label: "Zoom out", characters: ["-"], mod: true },
  zoomFit: { label: "Fit the canvas in view", characters: ["0"], mod: true },
  help: { label: "Keyboard shortcuts", characters: ["?"] },
};

export const shortcutGroups: ReadonlyArray<
  Readonly<{ label: string; actions: ReadonlyArray<CanvasAction> }>
> = [
  { label: "Tools", actions: ["select", "hand", "pipette", "text", "shape", "image"] },
  {
    label: "Edit",
    actions: ["undo", "redo", "duplicate", "remove", "rename", "center", "visibility"],
  },
  { label: "File", actions: ["create", "import", "project", "png"] },
  { label: "View", actions: ["zoomIn", "zoomOut", "zoomFit", "help"] },
];

export const labelOf = (action: CanvasAction): string => shortcuts[action].label;

/** The keys to show for an action, as this platform names them. */
export const keysOf = (action: CanvasAction): ReadonlyArray<string> => {
  const { chords, characters = [], mod = false } = shortcuts[action];
  return chords === undefined
    ? [...(mod ? [Hotkeys.isMac ? "⌘" : "Ctrl"] : []), ...characters.slice(0, 1)]
    : Hotkeys.keysOf(chords[0]);
};

/** The chords, for `Hotkeys.stream`. */
export const chordBindings = <M>(on: (action: CanvasAction) => M) =>
  CanvasAction.literals.flatMap((action) =>
    (shortcuts[action].chords ?? []).map((keys): Hotkeys.Binding<M> => ({
      keys,
      mapEvent: () => on(action),
    })),
  );

/** The characters, for `HtmlSubscription.shortcuts`. */
export const characterRows = <M>(on: (action: CanvasAction) => M) =>
  CanvasAction.literals.flatMap((action) => {
    const { characters = [], mod = false } = shortcuts[action];
    return characters.map((key) => ({ key, mod, message: on(action) }));
  });
