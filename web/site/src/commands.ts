import { ThemeMode, readThemeMode, saveThemeMode } from "@jfalava/ui-effect-ui/preferences";
import { SavedTabs, decodeSaved, encodeSaved } from "@jfalava/ui-effect-ui/tab-history";
import { Effect, Layer, Option, Schema } from "effect";
import { Command, Router } from "effect/ui";

import { isInstalled } from "./keweke/installed.ts";
import { railCookie } from "./rail.ts";
import { ServiceProvider } from "./services/catalog.ts";
import { providerOrderCookie } from "./services/provider-order.ts";

/**
 * The shell's browser-only work: saving and restoring the tabs, the colour mode, the rail
 * and the services' column order. The server renders the one tab in the address and runs none of
 * it.
 */

const TABS_KEY = "site:tabs";

/** What this browser kept, and the history index the page loaded at. */
export class RestoreTabs extends Command.Service<RestoreTabs>()("site/RestoreTabs", {
  args: {},
  success: Schema.Struct({
    saved: Schema.NullOr(SavedTabs),
    index: Schema.Int,
    theme: ThemeMode,
  }),
}) {}

export class SaveTabs extends Command.Service<SaveTabs>()("site/SaveTabs", {
  args: { saved: SavedTabs },
  success: Schema.Void,
}) {}

export class SaveTheme extends Command.Service<SaveTheme>()("site/SaveTheme", {
  args: { mode: ThemeMode },
  success: Schema.Void,
}) {}

export class SaveRail extends Command.Service<SaveRail>()("site/SaveRail", {
  args: { isCollapsed: Schema.Boolean },
  success: Schema.Void,
}) {}

export class SaveProviderOrder extends Command.Service<SaveProviderOrder>()(
  "site/SaveProviderOrder",
  { args: { order: Schema.Array(ServiceProvider) }, success: Schema.Void },
) {}

/** Keweke's installed app shows one tab, and leaves the browser's saved ones as they are. */
const readTabs = (): SavedTabs | null => {
  if (isInstalled()) {
    return null;
  }
  try {
    const text = localStorage.getItem(TABS_KEY);
    return text === null ? null : Option.getOrNull(decodeSaved(text));
  } catch {
    // Storage is blocked: the visit starts with the address's tab alone.
    return null;
  }
};

export const clientCommands = Layer.mergeAll(
  RestoreTabs.toLayer(
    Effect.gen(function* () {
      const router = yield* Router.Router;
      return () =>
        Effect.sync(() => ({
          saved: readTabs(),
          index: router.location().index,
          theme: readThemeMode(),
        }));
    }),
  ),
  SaveTabs.toLayer(({ saved }) =>
    Effect.sync(() => {
      if (isInstalled()) {
        return;
      }
      try {
        localStorage.setItem(TABS_KEY, encodeSaved(saved));
      } catch {
        // Storage is full or blocked: the tabs last this visit.
      }
    }),
  ),
  SaveTheme.toLayer(({ mode }) => Effect.sync(() => saveThemeMode(mode))),
  SaveRail.toLayer(({ isCollapsed }) =>
    Effect.sync(() => {
      document.cookie = railCookie(isCollapsed);
    }),
  ),
  SaveProviderOrder.toLayer(({ order }) =>
    Effect.sync(() => {
      document.cookie = providerOrderCookie(order);
    }),
  ),
);

/** The server runs no Commands, but the shell still requires them. */
export const serverCommands = Layer.mergeAll(
  RestoreTabs.toLayer(() => Effect.succeed({ saved: null, index: 0, theme: "system" as const })),
  SaveTabs.toLayer(() => Effect.void),
  SaveTheme.toLayer(() => Effect.void),
  SaveRail.toLayer(() => Effect.void),
  SaveProviderOrder.toLayer(() => Effect.void),
);
