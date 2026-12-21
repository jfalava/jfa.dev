import { Effect, Layer, Schema } from "effect";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { SiteApp } from "./App.ts";
import { clientCommands } from "./commands.ts";
import { clientData } from "./data.ts";
import { readRail } from "./rail.ts";
import { SiteRoute } from "./routes.ts";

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

const isRailCollapsed = readRail(document.cookie);

const Main = HtmlHydrate.hydrate(
  SiteApp,
  Router.props(SiteRoute).pipe(Effect.map(({ route }) => ({ route, isRailCollapsed }))),
  pageElement("app"),
  Schema.decodeSync(HydrationState)(pageElement("state").textContent),
).pipe(
  Layer.provide([clientData, clientCommands]),
  // RestoreTabs reads the Router's history index, so the Router sits below the commands.
  Layer.provideMerge(BrowserRouter.layer({ routes: SiteRoute })),
);

Effect.runFork(Layer.launch(Main));
