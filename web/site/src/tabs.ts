import * as TabHistory from "@jfalava/ui-effect-ui/tab-history";
import * as Workspace from "@jfalava/ui-effect-ui/workspace";
import { Array as Arr, Option } from "effect";

import { SiteRoute, hrefOf } from "./routes.ts";

/** The site's tabs: each has its own route history, and the focused one owns the address. */

export const { Tab, Group, TabSet } = TabHistory.schema(SiteRoute);
export type Tab = typeof Tab.Type;
export type Group = typeof Group.Type;
export type TabSet = typeof TabSet.Type;
export type Step = TabHistory.Step<SiteRoute>;

export const tabsOf = Workspace.panesOf<Tab>;
export const groupOf = Workspace.groupOf<Tab>;
export const activeGroup = Workspace.activeGroup<Tab>;
export const activeTab = Workspace.activePane<Tab>;

export const routeOf = (href: string): Option.Option<SiteRoute> =>
  Option.flatMap(SiteRoute.resolve(href), (resolved) =>
    resolved.notFound ? Option.none() : Option.some(resolved.route),
  );

export const {
  close,
  closeGroup,
  current,
  dock,
  dockRoute,
  duplicate,
  focus,
  focusToward,
  follow,
  initial,
  moveToward,
  open,
  openAt,
  placeGroup,
  rename,
  resize,
  restore,
  save,
  select,
  separate,
  show,
  step,
  unsplit,
} = TabHistory.make<SiteRoute>({
  href: hrefOf,
  resolve: routeOf,
  home: SiteRoute.Home(),
  isHome: (route) => route._tag === "Home",
});

/**
 * The tabs whose section has been on screen, plus the ones on screen now. Only these are
 * mounted: a restored tab loads its code and data when it is first shown, then keeps its state
 * while hidden.
 */
export const seenIn = (set: TabSet, seen: ReadonlyArray<string>): ReadonlyArray<string> => {
  const shown = new Set(tabsOf(activeGroup(set)).map((tab) => tab.id));
  return set.groups
    .flatMap(tabsOf)
    .map((tab) => tab.id)
    .filter((id) => shown.has(id) || seen.includes(id));
};

/** The page in `tab` changed its own route, such as its search: that history entry is rewritten. */
export const rewrite = (set: TabSet, tab: string, route: SiteRoute): Step => ({
  set: {
    ...Workspace.updatePane(set, tab, (pane) => ({
      ...pane,
      history: Arr.map(pane.history, (entry, index) => (index === pane.at ? route : entry)),
    })),
    index: set.index,
  },
  // A hidden or unfocused tab keeps its route to itself: the address is the focused tab's.
  url: activeTab(set).id === tab ? Option.some(route) : Option.none(),
});
