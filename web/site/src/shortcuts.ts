import { commandBindings, commandChord } from "@jfalava/ui-effect-ui/hotkeys";
import type { Binding, HotkeyChord } from "@jfalava/ui-effect-ui/hotkeys";
import type { Side } from "@jfalava/ui-effect-ui/workspace";
import { Schema } from "effect";

/**
 * The tabs' keyboard shortcuts, tBCProject's: a key on Ctrl+⌘ on macOS, or Ctrl+Alt elsewhere,
 * which fire while typing too. An arrow moves the focus between a split view's pages, and with
 * Shift it moves the page.
 */

export const TabCommand = Schema.Literals(["newTab", "tabs", "close", "home", "unsplit", "rail"]);
export type TabCommand = typeof TabCommand.Type;

const commandKeys = {
  newTab: "N",
  tabs: "A",
  close: "W",
  home: "H",
  unsplit: "U",
  rail: "B",
} as const satisfies Record<TabCommand, string>;

const arrows = {
  left: "ArrowLeft",
  right: "ArrowRight",
  top: "ArrowUp",
  bottom: "ArrowDown",
} as const satisfies Record<Side, string>;
const sides = ["left", "right", "top", "bottom"] as const;

export const shortcutBindings = <M>(on: {
  readonly command: (command: TabCommand) => M;
  readonly focus: (side: Side) => M;
  readonly move: (side: Side) => M;
}): ReadonlyArray<Binding<M>> => [
  ...TabCommand.literals.flatMap((command) =>
    commandBindings(commandKeys[command], () => on.command(command)),
  ),
  ...sides.flatMap((side) => [
    ...commandBindings(arrows[side], () => on.focus(side)),
    ...([`Control+Alt+Shift+${arrows[side]}`, `Control+Shift+Meta+${arrows[side]}`] as const).map(
      (keys): Binding<M> => ({ keys, whileTyping: "Allow", mapEvent: () => on.move(side) }),
    ),
  ]),
];

/** The local chord for a command, for hints and `aria-keyshortcuts`. */
export const chordOf = (command: TabCommand): HotkeyChord => commandChord(commandKeys[command]);
