import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import ArrowUpRight01Icon from "@hugeicons/core-free-icons/ArrowUpRight01Icon";
import ComputerIcon from "@hugeicons/core-free-icons/ComputerIcon";
import GithubIcon from "@hugeicons/core-free-icons/GithubIcon";
import Menu01Icon from "@hugeicons/core-free-icons/Menu01Icon";
import Moon02Icon from "@hugeicons/core-free-icons/Moon02Icon";
import PaintBoardIcon from "@hugeicons/core-free-icons/PaintBoardIcon";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import Sun03Icon from "@hugeicons/core-free-icons/Sun03Icon";
import { ChromeTabs, StripTab, TabListPick } from "@jfalava/ui-effect-ui/chrome-tabs";
import * as Hotkeys from "@jfalava/ui-effect-ui/hotkeys";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import type { IconData } from "@jfalava/ui-effect-ui/icon";
import { MenuLabel, SidebarMenu, ThemeModeSegments } from "@jfalava/ui-effect-ui/menu";
import type { Result } from "@jfalava/ui-effect-ui/omnibar";
import { CommandPalette } from "@jfalava/ui-effect-ui/palette";
import { ThemeMode, applyThemeMode, systemThemeChanges } from "@jfalava/ui-effect-ui/preferences";
import { Sidebar, SidebarLabel } from "@jfalava/ui-effect-ui/sidebar";
import {
  Pane,
  PaneHint,
  Resizing,
  SplitPanes,
  Stage,
  StageSize,
  dividerShare,
  fitsSplit,
  physicalAxis,
  splitSizes,
} from "@jfalava/ui-effect-ui/split-panes";
import type { Space } from "@jfalava/ui-effect-ui/split-panes";
import { SavedTabs, canStep } from "@jfalava/ui-effect-ui/tab-history";
import { Toast, Toasts } from "@jfalava/ui-effect-ui/toast";
import * as Workspace from "@jfalava/ui-effect-ui/workspace";
import { Divider, Side } from "@jfalava/ui-effect-ui/workspace";
import { Array as Arr, Effect, Option, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Mount, Router, Subscription, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html, HtmlCommand, HtmlHead, HtmlSubscription } from "effect/ui/html";
import { ListNavigation, ToastProvider } from "effect/ui/kit";

import { RestoreTabs, SaveRail, SaveTabs, SaveTheme } from "./commands.ts";
import { GetCanvases, GetRepositories, ListName, watchListNames } from "./data.ts";
import type { RepositoryLink } from "./data.ts";
import { Grainient } from "./grainient.ts";
import { Locale } from "./keweke/text/locale.ts";
import { SiteRoute, hrefOf } from "./routes.ts";
import { apps, labelOf, playlistResults, sectionOf, sectionResults, sections } from "./sections.ts";
import { SharedList, previewOf } from "./share.ts";
import { chordOf, shortcutBindings } from "./shortcuts.ts";
import type { TabCommand } from "./shortcuts.ts";
import { TabPanel } from "./TabPanel.ts";
import {
  TabSet,
  activeGroup,
  activeTab,
  close,
  closeGroup,
  current,
  dock,
  dockRoute,
  duplicate,
  focus,
  focusToward,
  follow,
  groupOf,
  initial,
  moveToward,
  open,
  openAt,
  placeGroup,
  rename,
  resize,
  restore,
  rewrite,
  routeOf,
  save,
  seenIn,
  select,
  separate,
  show,
  step,
  tabsOf,
  unsplit,
} from "./tabs.ts";
import type { Group, Step, Tab } from "./tabs.ts";

/**
 * The page's shell, as tBCProject's: a sidebar of the apps beside a strip of tabs. Each tab
 * holds one app and its own history, dragging a tab onto a side of the page splits the view, and
 * the address is always the focused tab's.
 */

const { maxPanes, maxColumns, maxRows, maxName } = Workspace.defaults;

const dragTypes = {
  tab: "application/x-site-tab",
  group: "application/x-site-group",
  section: "application/x-site-section",
} as const;

/** What a drag carries: a tab, a strip entry, or a sidebar entry's href. */
const Dragging = Schema.Struct({
  tab: Schema.NullOr(Schema.String),
  group: Schema.NullOr(Schema.String),
  section: Schema.NullOr(Schema.String),
});
type Dragging = typeof Dragging.Type;

const PaletteAction = Schema.Literals([
  "newTab",
  "close",
  "unsplit",
  "rail",
  "light",
  "dark",
  "system",
]);
type PaletteAction = typeof PaletteAction.Type;

const SiteMessage = UiSchema.TaggedEnum({
  Navigated: {
    route: SiteRoute,
    action: Schema.Literals(["initial", "push", "replace", "pop"]),
    index: Schema.Int,
  },
  RestoredTabs: { saved: Schema.NullOr(SavedTabs), index: Schema.Int, theme: ThemeMode },
  RewroteRoute: { tab: Schema.String, route: SiteRoute },
  FollowedLink: { href: Schema.String, isNewTab: Schema.Boolean },
  SelectedGroup: { id: Schema.String },
  FocusedTab: { id: Schema.String },
  ClickedNewTab: {},
  ClickedClose: { tab: Schema.String },
  ClickedCloseGroup: { group: Schema.String },
  ClickedSeparate: { tab: Schema.String },
  ClickedUnsplit: { group: Schema.String },
  ClickedDuplicate: { group: Schema.String },
  ClickedBack: {},
  ClickedForward: {},
  OpenedTabMenu: { group: Schema.String, fromKeyboard: Schema.Boolean },
  ClosedTabMenu: {},
  ClickedRename: { group: Schema.String, label: Schema.String },
  TypedName: { text: Schema.String },
  SavedName: { refocus: Schema.Boolean },
  CanceledRename: {},
  OpenedTabList: {},
  ClosedTabList: {},
  MovedInTabList: { from: Schema.Int, key: Schema.String },
  PickedFromTabList: { group: Schema.String },
  StartedDrag: { dragging: Dragging },
  EndedDrag: {},
  HoveredPane: PaneHint.fields,
  LeftPane: { target: Schema.String },
  DroppedOnPane: {
    tab: Schema.NullOr(Schema.String),
    section: Schema.NullOr(Schema.String),
    ...PaneHint.fields,
  },
  HoveredGroup: { group: Schema.String, after: Schema.Boolean },
  LeftGroup: { group: Schema.String },
  DroppedOnStrip: {
    beside: Schema.NullOr(Schema.String),
    after: Schema.Boolean,
    ...Dragging.fields,
  },
  MeasuredStage: { space: StageSize },
  PressedDivider: { group: Schema.String, divider: Divider, at: Schema.Finite },
  MovedDivider: { at: Schema.Finite },
  ReleasedDivider: {},
  ResizedPanes: { group: Schema.String, divider: Divider, share: Schema.Finite },
  PressedTabList: {},
  PressedClose: {},
  PressedHome: {},
  PressedUnsplit: {},
  PressedFocus: { side: Side },
  PressedMove: { side: Side },
  PressedSlash: {},
  ToggledRail: {},
  LeftRail: {},
  OpenedDrawer: {},
  ClosedDrawer: {},
  OpenedMenu: {},
  ClosedMenu: {},
  PickedTheme: { mode: ThemeMode },
  ChangedSystemTheme: {},
  ReadLists: { lists: Schema.Array(ListName) },
  PressedPalette: {},
  ClosedPalette: {},
  PickedFromPalette: { href: Schema.String, isNewTab: Schema.Boolean },
});
type SiteMessage = typeof SiteMessage.Type;

const SiteModel = Schema.Struct({
  set: TabSet,
  /** The tabs shown so far, which stay mounted while hidden (tabs.ts). */
  seen: Schema.Array(Schema.String),
  /** Counts presses of / since the tabs last changed; the focused page's search takes them. */
  focusRequest: Schema.Int,
  /**
   * Running in the browser, past hydration. The server can't tell a Mac, so key hints wait for
   * this, or the first render would differ from the server's.
   */
  isRestored: Schema.Boolean,
  theme: ThemeMode,
  /** Keweke's lists, read once a tab or the palette names them. */
  lists: Schema.Array(ListName),
  isRailCollapsed: Schema.Boolean,
  /** Just collapsed under the pointer: the rail stays shut until the pointer leaves. */
  isRailSettling: Schema.Boolean,
  isDrawerOpen: Schema.Boolean,
  /** The sidebar footer's Appearance menu. */
  isMenuOpen: Schema.Boolean,
  isPaletteOpen: Schema.Boolean,
  isTabListOpen: Schema.Boolean,
  tabMenu: Schema.NullOr(Schema.Struct({ group: Schema.String, fromKeyboard: Schema.Boolean })),
  renaming: Schema.NullOr(
    Schema.Struct({ group: Schema.String, label: Schema.String, draft: Schema.String }),
  ),
  dragging: Schema.NullOr(Dragging),
  paneHint: Schema.NullOr(PaneHint),
  stripHint: Schema.NullOr(Schema.Struct({ group: Schema.String, after: Schema.Boolean })),
  space: StageSize,
  resizing: Schema.NullOr(Resizing),
});
type SiteModel = typeof SiteModel.Type;

// TABS

const dragEnded = { dragging: null, paneHint: null, stripHint: null } as const;

/** The Model after a step of the tabs. */
const at = (model: SiteModel, set: TabSet) => ({
  set,
  seen: seenIn(set, model.seen),
  focusRequest: 0,
});

/** What a step of the tabs leaves to do: save them, and move the address with the focus. */
const effects = (next: Step) => [
  SaveTabs.make({ saved: save(next.set) }).pipe(Command.asNoop),
  ...Option.toArray(
    Option.map(next.url, (route) =>
      (next.push === true ? Router.push : Router.replace)(SiteRoute, route).pipe(Command.asNoop),
    ),
  ),
];

const stay = (set: TabSet): Step => ({ set, url: Option.none() });

const feedback = (title: string | null) =>
  title === null
    ? Toast.RequestedClose({ id: "tabs" })
    : Toast.RequestedAdd({ toast: { id: "tabs", title, type: "error" } });

const tabFeedback = (next: Step) =>
  feedback(next.full === true ? `${maxPanes} tabs are open. Close one to open another.` : null);

/** Moves the keyboard's focus onto the focused page, out of a field on the page it left. */
const focusPane = (set: TabSet) =>
  HtmlCommand.focus(Pane.at(activeTab(set).id), () => Component.noop, { preventScroll: true });

const dropErrors = {
  limit: `A tab holds ${maxColumns} columns of ${maxRows} pages, and the window ${maxPanes} pages`,
  space: "There is no room for another page. Enlarge the window or close one.",
} as const;

/** The tabs with a tab or a sidebar entry docked beside a page, or why it can't be. */
const planDrop = (
  set: TabSet,
  space: Space,
  { tab, section, target, side, span }: Pick<Dragging, "tab" | "section"> & typeof PaneHint.Type,
): Step | keyof typeof dropErrors => {
  const route = Option.flatMap(Option.fromNullishOr(section), routeOf);
  const next =
    tab !== null
      ? dock(set, tab, target, side, span)
      : Option.isSome(route)
        ? dockRoute(set, route.value, target, side, span)
        : undefined;
  if (next === undefined || next.set === set) {
    return "limit";
  }
  return fitsSplit(activeGroup(next.set), space) ? next : "space";
};

/** What the strip calls a tab. A canvas's or a list's name comes from the ones in this browser. */
type NameTab = (tab: Tab) => string;

const namerOf = (
  result: AsyncResult.AsyncResult<typeof GetCanvases.success.Type, unknown>,
  lists: ReadonlyArray<ListName>,
  shared: SharedList | null,
) => {
  const canvases = Option.getOrUndefined(AsyncResult.value(result))?.canvases ?? [];
  const names = {
    canvases: new Map(canvases.map(({ id, name }) => [id, name])),
    lists: new Map([
      // The name in this browser wins: it follows a list that is renamed.
      ...(shared === null ? [] : [[shared.address, shared.title] as const]),
      ...lists.flatMap(({ id, alias, title }) => [
        [id, title] as const,
        [alias ?? id, title] as const,
      ]),
    ]),
  };
  return (tab: Tab) => labelOf(current(tab), names);
};

// PALETTE

const ACTION_HREF = "action:";
const TAB_HREF = "tab:";

const themeIcons: Record<ThemeMode, IconData> = {
  light: Sun03Icon,
  dark: Moon02Icon,
  system: ComputerIcon,
};

const actions: ReadonlyArray<{
  readonly action: PaletteAction;
  readonly title: string;
  readonly command?: TabCommand;
}> = [
  { action: "newTab", title: "New tab", command: "newTab" },
  { action: "close", title: "Close this tab", command: "close" },
  { action: "unsplit", title: "Split pages into tabs", command: "unsplit" },
  { action: "rail", title: "Collapse or expand the sidebar", command: "rail" },
  { action: "light", title: "Use the light theme" },
  { action: "dark", title: "Use the dark theme" },
  { action: "system", title: "Use the system theme" },
];

/** A label, with its shortcut once the platform is known. */
const hinted = (model: SiteModel, label: string, command: TabCommand) =>
  model.isRestored ? `${label} (${Hotkeys.labelOf(chordOf(command))})` : label;

const paletteLists = (model: SiteModel, nameTab: NameTab) => {
  const row = (kind: "page" | "action", href: string, title: string, meta: string): Result => ({
    key: href,
    kind,
    title,
    meta,
    href,
    thumb: null,
    pills: [],
  });
  const tabs = model.set.groups
    .flatMap(tabsOf)
    .map((tab) => row("page", TAB_HREF + tab.id, nameTab(tab), "Open tab"));
  const lists = model.lists.map(({ id, alias, title }) =>
    row(
      "page",
      hrefOf(SiteRoute.KewekeList({ params: { address: alias ?? id }, search: {} })),
      title,
      "KEWEKE list",
    ),
  );
  const commands = actions.map(({ action, title, command }) =>
    row(
      "action",
      ACTION_HREF + action,
      title,
      command !== undefined && model.isRestored ? Hotkeys.labelOf(chordOf(command)) : "",
    ),
  );
  return {
    index: [...sectionResults, ...playlistResults, ...lists, ...commands, ...tabs],
    suggestions: [
      { label: "Open tabs", items: tabs },
      { label: "Apps", items: sectionResults },
      { label: "Lists", items: lists.slice(0, 5) },
      { label: "Actions", items: commands },
    ],
  };
};

/** A palette action, run as the Message its button or shortcut sends. */
const RunAction = Command.make("site/RunAction", { args: { action: PaletteAction } }, (args) =>
  Effect.succeed(
    (
      {
        newTab: SiteMessage.ClickedNewTab(),
        close: SiteMessage.PressedClose(),
        unsplit: SiteMessage.PressedUnsplit(),
        rail: SiteMessage.ToggledRail(),
        light: SiteMessage.PickedTheme({ mode: "light" }),
        dark: SiteMessage.PickedTheme({ mode: "dark" }),
        system: SiteMessage.PickedTheme({ mode: "system" }),
      } satisfies Record<PaletteAction, SiteMessage>
    )[args.action],
  ),
);
const isAction = Schema.is(PaletteAction);

const RepaintSystemTheme = Command.make("site/RepaintSystemTheme", {}, () =>
  Effect.sync(() => {
    applyThemeMode("system");
    return Component.noop;
  }),
);

// VIEW

const sidebarView = (
  h: Html.H<SiteMessage>,
  model: SiteModel,
  repositories: ReadonlyArray<RepositoryLink>,
) => {
  const shown = sectionOf(current(activeTab(model.set)))?.href;
  // The Router follows a plain click in the focused tab. Dragged, the entry opens in a tab of
  // its own or beside a page.
  const link = ({ href, label, icon }: (typeof sections)[number]) =>
    h.a
      .key(href)
      .attrs({ href, "aria-current": href === shown ? "page" : undefined })
      .draggable({ [dragTypes.section]: href }, { effectAllowed: "move" })
      .on(
        "dragstart",
        SiteMessage.StartedDrag({ dragging: { tab: null, group: null, section: href } }),
      )
      .on("dragend", SiteMessage.EndedDrag())
      .children(SidebarLabel(h, icon, label));
  const external = (href: string, icon: IconData, label: string) =>
    h.a
      .attrs({
        href,
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": `${label} (opens in a new tab)`,
      })
      .children(
        h.span
          .class("ui-side-label")
          .children(
            Icon(h, icon),
            h.span.children(label),
            h.span.class("ml-auto shrink-0 text-faint").children(Icon(h, ArrowUpRight01Icon)),
          ),
      );
  return Sidebar(h, {
    brand: h.a
      .attrs({ href: "/", "aria-label": "jfa.dev" })
      .class("font-sans text-lg font-bold tracking-tight")
      .children(h.span.children("jfa.dev")),
    navLabel: "Navigation",
    home: sections.slice(0, 1).map(link),
    groups: [
      { label: "Apps", items: apps.map(link) },
      {
        label: "Projects",
        href: "https://github.com/jfalava?tab=repositories",
        items: repositories.map(({ url, name }) => external(url, GithubIcon, name)),
      },
    ],
    footer: [
      external("https://ui.jfa.dev/", PaintBoardIcon, "Branding"),
      external("https://github.com/jfalava/jfa.dev", GithubIcon, "Source"),
      SidebarMenu(h, {
        open: model.isMenuOpen,
        icon: themeIcons[model.theme],
        label: "Appearance",
        onOpen: SiteMessage.OpenedMenu(),
        onClose: () => SiteMessage.ClosedMenu(),
        children: [
          MenuLabel(h, "Theme"),
          ThemeModeSegments(h, {
            label: "Theme",
            current: model.theme,
            onChange: (mode) => SiteMessage.PickedTheme({ mode }),
          }),
        ],
      }),
    ],
    isRailCollapsed: model.isRailCollapsed,
    isRailSettling: model.isRailSettling,
    toggleLabel: hinted(model, `${model.isRailCollapsed ? "Expand" : "Collapse"} sidebar`, "rail"),
    onToggleRail: SiteMessage.ToggledRail(),
    onLeaveRail: SiteMessage.LeftRail(),
    drawer: {
      open: model.isDrawerOpen,
      title: "Navigation",
      closeLabel: "Close navigation",
      onOpen: SiteMessage.OpenedDrawer(),
      onClose: SiteMessage.ClosedDrawer(),
    },
  });
};

const paletteView = (h: Html.H<SiteMessage>, model: SiteModel, nameTab: NameTab) =>
  CommandPalette(h, {
    key: "palette",
    props: {
      id: "palette",
      open: model.isPaletteOpen,
      placeholder: "Go to an app or a tab, or run a command",
      ...paletteLists(model, nameTab),
      results: [],
      searching: false,
      records: false,
      // The shell listens instead: / belongs to the focused page's own search when it has one.
      shortcut: false,
    },
    onEmit: {
      RequestedOpen: () => SiteMessage.PressedPalette(),
      RequestedClose: () => SiteMessage.ClosedPalette(),
      Navigated: (navigation) => SiteMessage.PickedFromPalette(navigation),
      SearchedRecords: () => undefined,
      SearchedAll: () => undefined,
    },
  });

const splitLabels = {
  resizeColumns: "Resize columns",
  resizePages: "Resize pages",
  resizeHint: "Drag or use the arrow keys to resize, double-click to even out",
  minimum: { column: "minimum width", row: "minimum height" },
  dock: {
    left: (label: string) => `Dock ${label} on the left`,
    right: (label: string) => `Dock ${label} on the right`,
    top: (label: string) => `Dock ${label} above`,
    bottom: (label: string) => `Dock ${label} below`,
  },
  fullColumn: "Full-height column",
  inColumn: "Within this column",
  dragPage: (label: string) => `Drag ${label} beside another page, or onto the tabs`,
  separate: (label: string) => `Move ${label} to a tab of its own`,
  close: (label: string) => `Close ${label}`,
} as const;

/** One strip entry's right-click menu, which acts on the whole entry. */
const tabMenuItems = (
  model: SiteModel,
  nameTab: NameTab,
  closeOf: (group: Group) => SiteMessage,
) => {
  const group = model.set.groups.find((each) => each.id === model.tabMenu?.group);
  if (group === undefined) {
    return [];
  }
  const lone = Workspace.isSplit(group) ? undefined : group.columns[0][0];
  return [
    {
      value: "rename",
      label: "Rename",
      disabled: false,
      message: SiteMessage.ClickedRename({
        group: group.id,
        label: tabsOf(group).map(nameTab).join(" · "),
      }),
    },
    {
      value: "duplicate",
      label: "Duplicate",
      disabled: duplicate(model.set, group.id).set === model.set,
      message: SiteMessage.ClickedDuplicate({ group: group.id }),
    },
    {
      value: "split",
      label: "Open beside this page",
      disabled: lone === undefined || group.id === model.set.active,
      message:
        lone &&
        SiteMessage.DroppedOnPane({
          tab: lone.id,
          section: null,
          target: activeTab(model.set).id,
          side: "right",
          span: false,
        }),
    },
    {
      value: "close",
      label: "Close",
      disabled: false,
      separatorBefore: true,
      message: closeOf(group),
    },
  ];
};

/** `content` places a tab's page, which the shell binds. */
const tabsView = <R>(
  h: Html.H<SiteMessage>,
  model: SiteModel,
  nameTab: NameTab,
  content: (tab: string) => View.Child<SiteMessage, R> | null,
) => {
  const { set, space, dragging, paneHint } = model;
  const focused = activeTab(set);
  const isProjecting =
    dragging !== null && (dragging.tab !== null || dragging.section !== null) && !space.phone;
  const plan =
    isProjecting && paneHint !== null ? planDrop(set, space, { ...dragging, ...paneHint }) : null;
  const preview =
    typeof plan === "string"
      ? dropErrors[plan]
      : plan !== null && paneHint !== null
        ? {
            group: activeGroup(plan.set),
            incoming: activeTab(plan.set),
            side:
              dragging?.tab === paneHint.target ? Workspace.opposite[paneHint.side] : paneHint.side,
          }
        : undefined;
  const closeOf = (group: Group) =>
    Workspace.isSplit(group)
      ? SiteMessage.ClickedCloseGroup({ group: group.id })
      : SiteMessage.ClickedClose({ tab: group.columns[0][0].id });

  const groupView = (group: Group) =>
    SplitPanes(h, {
      group,
      space,
      resizing: model.resizing,
      projecting: group.id === set.active && isProjecting,
      preview,
      labels: splitLabels,
      label: nameTab,
      content: (tab) => content(tab.id),
      tabType: dragTypes.tab,
      externalTypes: [dragTypes.section],
      onFocus: ({ id }) => SiteMessage.FocusedTab({ id }),
      onDragStart: ({ id }) =>
        SiteMessage.StartedDrag({ dragging: { tab: id, group: null, section: null } }),
      onDragEnd: SiteMessage.EndedDrag(),
      onHover: (hint) => SiteMessage.HoveredPane(hint),
      onLeave: (target) => SiteMessage.LeftPane({ target }),
      onDrop: (hint, data) =>
        SiteMessage.DroppedOnPane({
          ...hint,
          tab: data[dragTypes.tab] ?? null,
          section: data[dragTypes.section] ?? null,
        }),
      onSeparate: ({ id }) => SiteMessage.ClickedSeparate({ tab: id }),
      onClose: ({ id }) => SiteMessage.ClickedClose({ tab: id }),
      onPress: (event) => SiteMessage.PressedDivider(event),
      onMove: (position) => SiteMessage.MovedDivider({ at: position }),
      onRelease: SiteMessage.ReleasedDivider(),
      onResize: (event) => SiteMessage.ResizedPanes(event),
    });

  const iconButton = (
    label: string,
    icon: IconData,
    message: SiteMessage,
    options: { readonly className?: string; readonly isDisabled?: boolean } = {},
  ) =>
    h.button
      .class("ui-icon-button", options.className)
      .attrs({ type: "button", "aria-label": label, title: label })
      .disabled(options.isDisabled === true)
      .on("click", message)
      .children(Icon(h, icon, "ui-icon-sm"));
  const allTabs = `All tabs (${set.groups.length})`;

  return ChromeTabs(h, {
    active: set.active,
    entries: set.groups.map((group) => {
      const icon = sectionOf(current(group.columns[0][0]))?.icon;
      return {
        id: group.id,
        name: group.name,
        focus: group.focus,
        pages: tabsOf(group).map((tab) => ({ id: tab.id, label: nameTab(tab) })),
        mark: !Workspace.isSplit(group) && icon !== undefined && Icon(h, icon, "ui-icon-sm"),
        panel: () => groupView(group),
        onClose: closeOf(group),
      };
    }),
    stageMount: Stage().pipe(Mount.map((size) => SiteMessage.MeasuredStage({ space: size }))),
    labels: {
      tabs: "Tabs",
      locked: "Locked",
      unsplit: (label) => `Split ${label} into tabs`,
      close: (label) => `Close ${label}`,
      closeNamed: (name) => `Close ${name}`,
      closeTitle: "Close",
    },
    onSelect: (id) => SiteMessage.SelectedGroup({ id }),
    onFocus: (id) => SiteMessage.FocusedTab({ id }),
    onUnsplit: (group) => SiteMessage.ClickedUnsplit({ group }),
    leading: [
      iconButton("Open navigation", Menu01Icon, SiteMessage.OpenedDrawer(), {
        className: "ui-phone-only",
      }),
      iconButton("Back in this tab", ArrowLeft01Icon, SiteMessage.ClickedBack(), {
        isDisabled: !canStep(focused, -1),
      }),
      iconButton("Forward in this tab", ArrowRight01Icon, SiteMessage.ClickedForward(), {
        isDisabled: !canStep(focused, 1),
      }),
    ],
    trailing: [
      iconButton("Search", Search01Icon, SiteMessage.PressedPalette(), {
        className: "ui-strip-search",
      }),
    ],
    menu: {
      target: model.tabMenu,
      items: tabMenuItems(model, nameTab, closeOf),
      showKeys: false,
      onOpen: (group, fromKeyboard) => SiteMessage.OpenedTabMenu({ group, fromKeyboard }),
      onClose: SiteMessage.ClosedTabMenu(),
    },
    rename: {
      label: "Tab name",
      editing: model.renaming,
      maxLength: maxName,
      onInput: (text) => SiteMessage.TypedName({ text }),
      onSave: (refocus) => SiteMessage.SavedName({ refocus }),
      onCancel: SiteMessage.CanceledRename(),
    },
    drag: {
      types: dragTypes,
      dragging,
      sectionDrop: typeof dragging?.section === "string" && !space.phone,
      hint: model.stripHint,
      onStart: (group, tab) => SiteMessage.StartedDrag({ dragging: { group, tab, section: null } }),
      onEnd: SiteMessage.EndedDrag(),
      onHover: (group, after) => SiteMessage.HoveredGroup({ group, after }),
      onLeave: (group) => SiteMessage.LeftGroup({ group }),
      onDrop: (drop) => SiteMessage.DroppedOnStrip(drop),
    },
    newTab: {
      label: "New tab",
      title: hinted(model, "New tab", "newTab"),
      disabled: Workspace.paneCount(set) >= maxPanes,
      message: SiteMessage.ClickedNewTab(),
    },
    list: {
      label: allTabs,
      title: hinted(model, allTabs, "tabs"),
      open: model.isTabListOpen,
      onOpen: SiteMessage.OpenedTabList(),
      onClose: SiteMessage.ClosedTabList(),
      onPick: (group) => SiteMessage.PickedFromTabList({ group }),
      onMove: (from, key) => SiteMessage.MovedInTabList({ from, key }),
    },
  });
};

const SiteProps = Schema.Struct({
  route: SiteRoute,
  isRailCollapsed: Schema.Boolean,
  /** Keweke's language, which the server alone can work out from the request. */
  locale: Locale,
  /** The published list the address names, read by the server so that its preview can name it. */
  sharedList: Schema.NullOr(SharedList),
});

const Shell = Html.component({
  name: "Shell",
  props: SiteProps,
  model: SiteModel,
  message: SiteMessage,
  queries: {
    repositories: { query: GetRepositories, args: () => ({}) },
    canvases: {
      query: GetCanvases,
      args: ({ model }) =>
        model.set.groups.flatMap(tabsOf).some((tab) => current(tab)._tag === "Canvas")
          ? {}
          : undefined,
    },
  },
  children: ($) => {
    const tabs = $.model.set.groups.flatMap(tabsOf);
    const focused = activeTab($.model.set).id;
    const shown = new Set(tabsOf(activeGroup($.model.set)).map((tab) => tab.id));
    return {
      panels: Component.childMany(TabPanel, {
        keys: $.model.seen,
        props: (id) => {
          const tab = tabs.find((each) => each.id === id);
          if (tab === undefined) {
            throw new Error(`No tab ${id}: seenIn lists only the open tabs`);
          }
          return {
            tab: id,
            route: current(tab),
            locale: $.props.locale,
            isShown: shown.has(id),
            isFocused: id === focused && !$.model.isPaletteOpen,
            focusRequest: id === focused ? $.model.focusRequest : 0,
          };
        },
        // PageEvents are the shell's own Messages.
        onEmit: (event) => event,
      }),
    };
  },
}).make({
  // The server renders the address's tab alone. The saved tabs come back around it after
  // hydration, so the first client render matches the server's.
  init: ($) => {
    const set = initial($.props.route, 0);
    return $.set({
      set,
      seen: seenIn(set, []),
      focusRequest: 0,
      isRestored: false,
      theme: "system",
      lists: [],
      isRailCollapsed: $.props.isRailCollapsed,
      isRailSettling: false,
      isDrawerOpen: false,
      isMenuOpen: false,
      isPaletteOpen: false,
      isTabListOpen: false,
      tabMenu: null,
      renaming: null,
      space: { width: 0, height: 0, phone: false },
      resizing: null,
      ...dragEnded,
    }).run(RestoreTabs.make({}).pipe(Command.map(SiteMessage.RestoredTabs)));
  },
  update: {
    Navigated: ($, navigation) => {
      const next = follow($.model.set, navigation);
      return $.evolve({ ...at($.model, next.set), isDrawerOpen: false })
        .send(ToastProvider, tabFeedback(next))
        .run(...effects(next));
    },
    RestoredTabs: ($, { saved, index, theme }) => {
      const loaded = { ...$.model.set, index };
      const set = saved === null ? loaded : restore(loaded, saved);
      return $.evolve({ ...at($.model, set), theme, isRestored: true }).run(...effects(stay(set)));
    },
    RewroteRoute: ($, { tab, route }) => {
      const next = rewrite($.model.set, tab, route);
      // Typing in a page's search must not count as a tab change, which drops a focus request.
      return $.evolve({ set: next.set }).run(...effects(next));
    },
    FollowedLink: ($, { href, isNewTab }) => {
      const route = routeOf(href);
      if (Option.isNone(route)) {
        return $.model;
      }
      const next = isNewTab ? open($.model.set, route.value, true) : show($.model.set, route.value);
      return $.evolve(at($.model, next.set))
        .send(ToastProvider, tabFeedback(next))
        .run(...effects(next));
    },
    SelectedGroup: ($, { id }) => {
      const next = select($.model.set, id);
      return $.evolve(at($.model, next.set)).run(...effects(next));
    },
    // Every press inside a page reports here first, so its links and its search land in its tab.
    FocusedTab: ($, { id }) => {
      if (id === activeTab($.model.set).id) {
        return $.model;
      }
      const next = focus($.model.set, id);
      return $.evolve(at($.model, next.set)).run(...effects(next));
    },
    ClickedNewTab: ($) => {
      const next = open($.model.set, SiteRoute.Home(), true);
      return $.evolve(at($.model, next.set))
        .send(ToastProvider, tabFeedback(next))
        .run(...effects(next), focusPane(next.set));
    },
    ClickedClose: ($, { tab }) => {
      const next = close($.model.set, tab);
      return $.evolve(at($.model, next.set))
        .send(ToastProvider, feedback(null))
        .run(...effects(next));
    },
    ClickedCloseGroup: ($, { group }) => {
      const next = closeGroup($.model.set, group);
      return $.evolve(at($.model, next.set))
        .send(ToastProvider, feedback(null))
        .run(...effects(next));
    },
    ClickedSeparate: ($, { tab }) => {
      const next = separate($.model.set, tab);
      return $.evolve(at($.model, next.set)).run(...effects(next));
    },
    ClickedUnsplit: ($, { group }) => {
      const next = unsplit($.model.set, group);
      return $.evolve(at($.model, next.set)).run(...effects(next));
    },
    ClickedDuplicate: ($, { group }) => {
      const next = duplicate($.model.set, group);
      return $.evolve(at($.model, next.set)).run(...effects(next));
    },
    ClickedBack: ($) => {
      const next = step($.model.set, -1);
      return $.evolve(at($.model, next.set)).run(...effects(next));
    },
    ClickedForward: ($) => {
      const next = step($.model.set, 1);
      return $.evolve(at($.model, next.set)).run(...effects(next));
    },
    OpenedTabMenu: ($, tabMenu) => $.evolve({ tabMenu }),
    // Opened from the keyboard, the menu can't put the focus back itself: it goes to the tab on
    // screen, unless a Rename put it in the name field.
    ClosedTabMenu: ($) => {
      const closed = $.evolve({ tabMenu: null });
      return $.model.tabMenu?.fromKeyboard === true && $.model.renaming === null
        ? closed.run(HtmlCommand.focus(StripTab.at($.model.set.active), () => Component.noop))
        : closed;
    },
    ClickedRename: ($, { group, label }) => {
      const found = $.model.set.groups.find((each) => each.id === group);
      return found === undefined
        ? $.model
        : $.evolve({ renaming: { group, label, draft: found.name ?? label } });
    },
    TypedName: ($, { text }) =>
      $.model.renaming === null
        ? $.model
        : $.evolve({ renaming: { ...$.model.renaming, draft: text } }),
    // The pages' own label, left as it was, keeps the tab unnamed, so it follows its pages.
    SavedName: ($, { refocus }) => {
      const { renaming } = $.model;
      if (renaming === null) {
        return $.model;
      }
      const draft = renaming.draft.trim() === renaming.label ? "" : renaming.draft;
      const set = rename($.model.set, renaming.group, draft);
      return $.evolve({ set, renaming: null }).run(
        ...effects(stay(set)),
        ...(refocus ? [HtmlCommand.focus(StripTab.at(renaming.group), () => Component.noop)] : []),
      );
    },
    CanceledRename: ($) =>
      $.model.renaming === null
        ? $.model
        : $.evolve({ renaming: null }).run(
            HtmlCommand.focus(StripTab.at($.model.renaming.group), () => Component.noop),
          ),
    OpenedTabList: ($) => $.evolve({ isTabListOpen: true }),
    ClosedTabList: ($) => $.evolve({ isTabListOpen: false }),
    PressedTabList: ($) => $.evolve({ isTabListOpen: !$.model.isTabListOpen }),
    MovedInTabList: ($, { from, key }) => {
      const { groups } = $.model.set;
      const to = ListNavigation.target(key, { at: from, last: groups.length - 1 });
      const group = to === undefined ? undefined : groups[to];
      return group === undefined
        ? $.model
        : $.run(HtmlCommand.focus(TabListPick.at(group.id), () => Component.noop));
    },
    PickedFromTabList: ($, { group }) => {
      const next = select($.model.set, group);
      return $.evolve({ ...at($.model, next.set), isTabListOpen: false }).run(
        ...effects(next),
        focusPane(next.set),
      );
    },
    StartedDrag: ($, { dragging }) => $.evolve({ dragging }),
    EndedDrag: ($) => $.evolve(dragEnded),
    HoveredPane: ($, { target, side, span }) => {
      const was = $.model.paneHint;
      return was?.target === target && was.side === side && was.span === span
        ? $.model
        : $.evolve({ paneHint: { target, side, span } });
    },
    LeftPane: ($, { target }) =>
      $.model.paneHint?.target === target ? $.evolve({ paneHint: null }) : $.model,
    DroppedOnPane: ($, drop) => {
      const next = planDrop($.model.set, $.model.space, drop);
      return typeof next === "string"
        ? $.evolve(dragEnded).send(ToastProvider, feedback(dropErrors[next]))
        : $.evolve({ ...dragEnded, ...at($.model, next.set) })
            .send(ToastProvider, feedback(null))
            .run(...effects(next));
    },
    HoveredGroup: ($, { group, after }) => {
      const was = $.model.stripHint;
      return was?.group === group && was.after === after
        ? $.model
        : $.evolve({ stripHint: { group, after } });
    },
    LeftGroup: ($, { group }) =>
      $.model.stripHint?.group === group ? $.evolve({ stripHint: null }) : $.model,
    // A strip entry moves; a page out of a split view, or a sidebar entry, gets a tab there.
    DroppedOnStrip: ($, { beside, after, tab, group, section }) => {
      const { set } = $.model;
      const place = { beside: beside ?? Arr.lastNonEmpty(set.groups).id, after };
      const route = Option.flatMap(Option.fromNullishOr(section), routeOf);
      const next =
        group !== null
          ? stay(placeGroup(set, group, place))
          : tab !== null
            ? separate(set, tab, place)
            : Option.isSome(route)
              ? openAt(set, route.value, place)
              : stay(set);
      return $.evolve({ ...dragEnded, ...at($.model, next.set) })
        .send(ToastProvider, tabFeedback(next))
        .run(...effects(next));
    },
    MeasuredStage: ($, { space }) => $.evolve({ space, resizing: null }),
    // A divider measures its two sides once, then splits their joint size by where the pointer
    // is. The tabs are saved when the drag ends, not on every move.
    PressedDivider: ($, { group, divider, at: start }) =>
      $.evolve({
        resizing: {
          group,
          divider,
          start,
          initial: splitSizes(activeGroup($.model.set), $.model.space),
        },
      }),
    MovedDivider: ($, { at: position }) => {
      const { resizing, set } = $.model;
      if (resizing === null) {
        return $.model;
      }
      const share = dividerShare(activeGroup(set), resizing, position);
      return $.evolve({
        set: resize(set, resizing.group, resizing.divider, share, resizing.initial),
      });
    },
    ReleasedDivider: ($) =>
      $.model.resizing === null
        ? $.model
        : $.evolve({ resizing: null }).run(...effects(stay($.model.set))),
    ResizedPanes: ($, { group, divider, share }) => {
      const sizes = splitSizes(activeGroup($.model.set), $.model.space);
      const set = resize($.model.set, group, divider, share, sizes);
      return $.evolve({ set }).run(...effects(stay(set)));
    },
    PressedClose: ($) => {
      const next = close($.model.set, activeTab($.model.set).id);
      return $.evolve(at($.model, next.set))
        .send(ToastProvider, feedback(null))
        .run(...effects(next), focusPane(next.set));
    },
    PressedHome: ($) => {
      const next = show($.model.set, SiteRoute.Home());
      return $.evolve(at($.model, next.set)).run(...effects(next), focusPane(next.set));
    },
    PressedUnsplit: ($) => {
      const next = unsplit($.model.set, $.model.set.active);
      return $.evolve(at($.model, next.set)).run(...effects(next), focusPane(next.set));
    },
    PressedFocus: ($, { side }) => {
      const next = focusToward($.model.set, side);
      return $.evolve(at($.model, next.set)).run(...effects(next), focusPane(next.set));
    },
    PressedMove: ($, { side }) => {
      const next = moveToward($.model.set, side);
      const moved = activeGroup(next.set);
      if (
        next.set !== $.model.set &&
        Workspace.isSplit(moved) &&
        !fitsSplit(moved, $.model.space)
      ) {
        return $.send(ToastProvider, feedback(dropErrors.space));
      }
      return $.evolve(at($.model, next.set)).run(...effects(next), focusPane(next.set));
    },
    PressedSlash: ($) =>
      current(activeTab($.model.set))._tag === "Services"
        ? $.evolve({ focusRequest: $.model.focusRequest + 1 })
        : $.evolve({ isPaletteOpen: true, isDrawerOpen: false }),
    ToggledRail: ($) => {
      const isCollapsed = !$.model.isRailCollapsed;
      return $.evolve({ isRailCollapsed: isCollapsed, isRailSettling: isCollapsed }).run(
        SaveRail.make({ isCollapsed }).pipe(Command.asNoop),
      );
    },
    LeftRail: ($) => $.evolve({ isRailSettling: false }),
    OpenedDrawer: ($) => $.evolve({ isDrawerOpen: true }),
    ClosedDrawer: ($) => $.evolve({ isDrawerOpen: false, isMenuOpen: false }),
    OpenedMenu: ($) => $.evolve({ isMenuOpen: true }),
    ClosedMenu: ($) => $.evolve({ isMenuOpen: false }),
    PickedTheme: ($, { mode }) =>
      $.evolve({ theme: mode }).run(SaveTheme.make({ mode }).pipe(Command.asNoop)),
    ChangedSystemTheme: ($) => $.run(RepaintSystemTheme.make({})),
    ReadLists: ($, { lists }) => $.evolve({ lists }),
    PressedPalette: ($) => $.evolve({ isPaletteOpen: !$.model.isPaletteOpen, isDrawerOpen: false }),
    ClosedPalette: ($) => $.evolve({ isPaletteOpen: false }),
    PickedFromPalette: ($, { href, isNewTab }) => {
      const closed = $.evolve({ isPaletteOpen: false });
      const action = href.slice(ACTION_HREF.length);
      if (href.startsWith(ACTION_HREF) && isAction(action)) {
        return closed.run(RunAction.make({ action }));
      }
      if (href.startsWith(TAB_HREF)) {
        const id = href.slice(TAB_HREF.length);
        const next = groupOf($.model.set, id) ? focus($.model.set, id) : stay($.model.set);
        return closed.evolve(at($.model, next.set)).run(...effects(next), focusPane(next.set));
      }
      const route = routeOf(href);
      if (Option.isNone(route)) {
        return closed;
      }
      const next = isNewTab ? open($.model.set, route.value, true) : show($.model.set, route.value);
      return closed
        .evolve(at($.model, next.set))
        .send(ToastProvider, tabFeedback(next))
        .run(...effects(next));
    },
  },
  subscriptions: ({ model }) => [
    Router.subscription(SiteRoute, current(activeTab(model.set)), (route, { action, index }) =>
      SiteMessage.Navigated({ route, action, index }),
    ),
    model.isRestored &&
      model.theme === "system" &&
      Subscription.make(
        "system-theme",
        systemThemeChanges.pipe(Stream.map(() => SiteMessage.ChangedSystemTheme())),
      ),
    model.isRestored &&
      (model.isPaletteOpen ||
        model.set.groups.flatMap(tabsOf).some((tab) => current(tab)._tag === "KewekeList")) &&
      Subscription.make(
        "lists",
        watchListNames.pipe(Stream.map((lists) => SiteMessage.ReadLists({ lists }))),
      ),
    Subscription.make(
      "tab-shortcuts",
      Hotkeys.stream<SiteMessage>({
        bindings: shortcutBindings<SiteMessage>({
          command: (command) =>
            ({
              newTab: SiteMessage.ClickedNewTab(),
              tabs: SiteMessage.PressedTabList(),
              close: SiteMessage.PressedClose(),
              home: SiteMessage.PressedHome(),
              unsplit: SiteMessage.PressedUnsplit(),
              rail: SiteMessage.ToggledRail(),
            })[command],
          focus: (side) => SiteMessage.PressedFocus({ side }),
          move: (side) => SiteMessage.PressedMove({ side }),
        }),
      }),
    ),
    HtmlSubscription.shortcuts([
      {
        key: "k",
        mod: true,
        whileTyping: true,
        whileModal: true,
        message: SiteMessage.PressedPalette(),
      },
      // Shift is not read, so / matches however the layout types it: Shift+7 on a Spanish one.
      { key: "/", message: SiteMessage.PressedSlash() },
    ]),
  ],
  head: ($) => {
    const tab = activeTab($.model.set);
    const route = current(tab);
    const page = previewOf(route, $.props.sharedList);
    if (page === undefined) {
      return [
        HtmlHead.lang("en"),
        Head.title("Page not found"),
        HtmlHead.meta({ name: "robots", content: "noindex" }),
      ];
    }
    const { title, description, url, image, isIndexed } = page;
    const nameTab = namerOf($.queries.canvases, $.model.lists, $.props.sharedList);
    return [
      HtmlHead.lang("en"),
      // The tab of a page that is the visitor's own goes by what this browser calls it.
      Head.title(isIndexed ? title : `${nameTab(tab)} · ${sectionOf(route)?.title ?? ""}`),
      HtmlHead.meta({ name: "description", content: description }),
      isIndexed
        ? HtmlHead.link({ rel: "canonical", href: url })
        : HtmlHead.meta({ name: "robots", content: "noindex" }),
      HtmlHead.meta({ property: "og:type", content: "website" }),
      HtmlHead.meta({ property: "og:site_name", content: "jfa.dev" }),
      HtmlHead.meta({ property: "og:title", content: title }),
      HtmlHead.meta({ property: "og:description", content: description }),
      HtmlHead.meta({ property: "og:url", content: url }),
      HtmlHead.meta({ property: "og:image", content: image }),
      HtmlHead.meta({ property: "og:image:width", content: "1200" }),
      HtmlHead.meta({ property: "og:image:height", content: "630" }),
      // X takes the rest from the og: tags.
      HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
      // Keweke installs as an app of its own (keweke/installed.ts).
      HtmlHead.link({
        rel: "manifest",
        href: sectionOf(route)?.tag === "KewekeLists" ? "/keweke/manifest.json" : "/manifest.json",
      }),
    ];
  },
  view: (h, model) => {
    const nameTab = namerOf(h.queries.canvases, model.lists, h.props.sharedList);
    return h.div
      .class("site")
      .attr(
        "data-resizing",
        model.resizing
          ? physicalAxis(activeGroup(model.set), model.resizing.divider.axis)
          : undefined,
      )
      .children(
        h.canvas.class("site-ground").attr("aria-hidden", "true").onMount(Grainient()),
        sidebarView(
          h,
          model,
          Option.getOrElse(AsyncResult.value(h.queries.repositories), () => []),
        ),
        h.div
          .class("site-main")
          .children(tabsView(h, model, nameTab, (tab) => h.children.panels(tab))),
        paletteView(h, model, nameTab),
      );
  },
});

/** The shell under its notices, which it sends to the ToastProvider above it. */
export const SiteApp = Html.component({
  name: "SiteApp",
  props: SiteProps,
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    Toasts(h, {
      label: "Notifications",
      closeLabel: "Close",
      children: Shell(h, { props: h.props }),
    }),
});
