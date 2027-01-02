import "@jfalava/ui-brand/signature.css";
import "@jfalava/ui-brand/signature";
import { Effect, Layer, Schema } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { SiteApp } from "./App.ts";
import { clientCommands } from "./commands.ts";
import { clientData } from "./data.ts";
import { SiteRoute } from "./routes.ts";
import { startThemeColor } from "./theme-color.ts";

/** The state HtmlServer.document embedded, as Renderer.State types it. */
const HydrationState = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      "~deferred": Schema.optional(Schema.Array(Schema.String)),
      "~query": Schema.optional(Schema.Unknown),
      "~props": Schema.optional(Schema.Unknown),
      "~reported": Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
      "~static": Schema.optional(Schema.Boolean),
      "~key": Schema.optional(Schema.String),
    }),
    [Schema.Record(Schema.String, Schema.Unknown)],
  ),
);

/** An element the Worker writes into every page. */
const pageElement = (id: string) => {
  const element = document.getElementById(id);
  if (element === null) {
    throw new Error(`The page has no #${id}, which the Worker writes into every page`);
  }
  return element;
};

// A deploy replaces the hashed files, so a page from before it can't load a section it hasn't
// opened yet. The reload brings the new page.
window.addEventListener("vite:preloadError", () => window.location.reload());

startThemeColor();

const state = Schema.decodeSync(HydrationState)(pageElement("state").textContent);

const Main = HtmlHydrate.hydrate(
  SiteApp,
  HtmlHydrate.decodeProps(SiteApp, state),
  pageElement("app"),
  state,
).pipe(
  Layer.provide([clientData, clientCommands, AtomRegistry.layer]),
  // RestoreTabs reads the Router's history index, so the Router sits below the commands.
  Layer.provideMerge(BrowserRouter.layer({ routes: SiteRoute })),
);

Effect.runFork(Layer.launch(Main));
