import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ColorPickerIcon from "@hugeicons/core-free-icons/ColorPickerIcon";
import Copy01Icon from "@hugeicons/core-free-icons/Copy01Icon";
import Cursor01Icon from "@hugeicons/core-free-icons/Cursor01Icon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import HandIcon from "@hugeicons/core-free-icons/HandIcon";
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon";
import KeyboardIcon from "@hugeicons/core-free-icons/KeyboardIcon";
import MinusSignIcon from "@hugeicons/core-free-icons/MinusSignIcon";
import Redo02Icon from "@hugeicons/core-free-icons/Redo02Icon";
import SquareIcon from "@hugeicons/core-free-icons/SquareIcon";
import TextFontIcon from "@hugeicons/core-free-icons/TextFontIcon";
import Undo02Icon from "@hugeicons/core-free-icons/Undo02Icon";
import * as Hotkeys from "@jfalava/ui-effect-ui/hotkeys";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import type { IconData } from "@jfalava/ui-effect-ui/icon";
import { Toast } from "@jfalava/ui-effect-ui/toast";
import { Schema } from "effect";
import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlFiles, HtmlSubscription } from "effect/ui/html";
import { Dialog, FileDrop, ToastProvider } from "effect/ui/kit";

import { SiteFooter } from "../Footer.ts";
import {
  AddFont,
  AddImages,
  CreateCanvas,
  EditCanvas,
  ExportCanvas,
  ExportFormat,
  ImportCanvas,
  OpenCanvas,
  OpenedCanvas,
  openGraphLayer,
} from "../opengraph/commands.ts";
import type { Opened } from "../opengraph/commands.ts";
import { Edit, layerOf } from "../opengraph/editor.ts";
import type { Editor } from "../opengraph/editor.ts";
import type { Project } from "../opengraph/model.ts";
import { Stage, StageEvent, Tool } from "../opengraph/stage.ts";
import { SiteRoute, hrefOf } from "../routes.ts";

import { DraftField, MenuButton, iconButton } from "./canvas/controls.ts";
import { LayersPanel } from "./canvas/LayersPanel.ts";
import { NewFont, PropertiesPanel } from "./canvas/PropertiesPanel.ts";
import {
  CanvasAction,
  characterRows,
  chordBindings,
  keysOf,
  labelOf,
  shortcutGroups,
} from "./canvas/shortcuts.ts";
import { BoxSize, Measure } from "./measure.ts";

/**
 * One OpenGraph canvas in its editor. The canvas itself is shared by every tab that shows it
 * (opengraph/commands.ts); the tool, the zoom and the open menus are this tab's own.
 */

/** The smallest pane that holds the tools, the panels and a canvas one can still work on. */
const MIN_PANE = { width: 860, height: 460 };
/** Room left around a canvas that fits its stage. */
const STAGE_MARGIN = 48;
/** The longest side drawn on screen. Browsers refuse much larger canvases. */
const MAX_DRAWN = 6000;

const PageMessage = UiSchema.TaggedEnum({
  Edited: { edit: Edit },
  FailedSave: {},
  MeasuredPane: { size: BoxSize },
  MeasuredStage: { size: BoxSize },
  ReportedStage: { event: StageEvent },
  Pressed: { action: CanvasAction },
  ChoseImages: { files: Schema.Array(Schema.instanceOf(File)) },
  AddedImages: { skipped: Schema.Int },
  RejectedDrop: {},
  ChoseProject: { files: Schema.Array(Schema.instanceOf(File)) },
  AddedFont: { font: NewFont },
  Exported: { format: ExportFormat },
  Failed: { title: Schema.String },
  OpenedCanvas: { id: Schema.String },
  ChangedRenaming: { id: Schema.NullOr(Schema.String) },
  OpenedExport: {},
  ClosedExport: {},
  ClosedHelp: {},
});
type PageMessage = typeof PageMessage.Type;

const PageEvents = UiSchema.TaggedEnum({
  Navigated: { href: Schema.String, isNewTab: Schema.Boolean },
});

const PageModel = Schema.Struct({
  /** Unknown until the browser has laid the page out. */
  pane: Schema.NullOr(BoxSize),
  stage: Schema.NullOr(BoxSize),
  /** Screen pixels per canvas pixel, or `null` to fit the stage. */
  zoom: Schema.NullOr(Schema.Finite),
  tool: Tool,
  renaming: Schema.NullOr(Schema.String),
  isExportOpen: Schema.Boolean,
  isHelpOpen: Schema.Boolean,
});
type PageModel = typeof PageModel.Type;

type H = Html.H<PageMessage>;

const edited = (edit: Edit) => PageMessage.Edited({ edit });
const pressed = (action: CanvasAction) => PageMessage.Pressed({ action });

const failure = (title: string) =>
  Toast.RequestedAdd({ toast: { id: "opengraph", title, type: "error" } });

const editorIn = (opened: Opened): Editor | undefined =>
  opened._tag === "Open" ? opened.editor : undefined;

const isRoomy = ({ pane }: PageModel) =>
  pane !== null && pane.width >= MIN_PANE.width && pane.height >= MIN_PANE.height;

const scaleOf = ({ stage, zoom }: PageModel, { width, height }: Project): number =>
  zoom ??
  (stage === null
    ? 0.5
    : Math.max(
        0.05,
        Math.min(1, (stage.width - STAGE_MARGIN) / width, (stage.height - STAGE_MARGIN) / height),
      ));

/** The next tenth up or down from what shows now. */
const zoomed = (model: PageModel, project: Project, direction: 1 | -1): number => {
  const scale = scaleOf(model, project) * 10;
  const next = direction === 1 ? Math.floor(scale + 1.001) : Math.ceil(scale - 1.001);
  const most = Math.min(4, MAX_DRAWN / Math.max(project.width, project.height));
  return Math.min(most, Math.max(0.1, next / 10));
};

/** The selected layer's id, when it takes a colour from the canvas. */
const paintable = ({ project, selected }: Editor): string | undefined => {
  const layer = layerOf(project, selected);
  return layer === undefined || layer.type === "image" ? undefined : layer.id;
};

const pickImages = HtmlFiles.pick(({ files }) => PageMessage.ChoseImages({ files }), {
  accept: ["image/*"],
  multiple: true,
});
const pickProject = HtmlFiles.pick(({ files }) => PageMessage.ChoseProject({ files }), {
  accept: [".ogproj"],
});

/** Applies an edit to the shared canvas, and reports one that could not be saved. */
const save = (id: string, edit: Edit) =>
  EditCanvas.make({ id, edit }).pipe(
    Command.match({
      onSuccess: () => Component.noop,
      onFailure: () => PageMessage.FailedSave(),
    }),
  );

const download = (project: Project, format: ExportFormat) =>
  ExportCanvas.make({ project, format }).pipe(
    Command.match({
      onSuccess: () => Component.noop,
      onFailure: () => PageMessage.Failed({ title: "The canvas could not be exported" }),
    }),
  );

const zooms = { zoomIn: 1, zoomOut: -1 } as const;

// VIEW

/** A button's tooltip: what it does and its keys. */
const hinted = (action: CanvasAction) => `${labelOf(action)} (${keysOf(action).join(" ")})`;

const toolsView = (h: H, editor: Editor, tool: Tool) => {
  const layer = layerOf(editor.project, editor.selected);
  const isFixed = layer === undefined || layer.locked;
  const button = (action: CanvasAction, icon: IconData, isDisabled = false) =>
    iconButton(h, hinted(action), icon, pressed(action), { isDisabled });
  const toolButton = (action: Tool, icon: IconData, isDisabled = false) =>
    iconButton(h, hinted(action), icon, pressed(action), {
      isDisabled,
      isPressed: tool === action,
    });
  return h.div
    .class("canvas-tools")
    .attrs({ role: "toolbar", "aria-label": "Tools", "aria-orientation": "vertical" })
    .children(
      toolButton("select", Cursor01Icon),
      toolButton("hand", HandIcon),
      toolButton("pipette", ColorPickerIcon, paintable(editor) === undefined),
      h.hr,
      button("text", TextFontIcon),
      button("shape", SquareIcon),
      button("image", Image01Icon),
      h.hr,
      button("duplicate", Copy01Icon, isFixed),
      button("remove", Delete02Icon, isFixed),
      h.hr,
      button("undo", Undo02Icon, editor.past.length === 0),
      button("redo", Redo02Icon, editor.future.length === 0),
    );
};

const headView = (h: H, scope: string, project: Project, model: PageModel) =>
  h.header.class("canvas-head").children(
    h.h1.class("sr-only").children(project.name),
    DraftField(h, {
      key: "name",
      props: {
        id: `${scope}-name`,
        value: project.name,
        label: "Canvas name",
        className: "canvas-name",
      },
      onEmit: {
        Committed: ({ text }) => edited(Edit.Renamed({ name: text })),
        Canceled: () => undefined,
      },
    }),
    iconButton(h, hinted("help"), KeyboardIcon, pressed("help")),
    MenuButton(h, {
      key: "export",
      open: model.isExportOpen,
      label: "Export",
      className: "ui-button",
      children: h.span
        .class("inline-flex items-center gap-1")
        .children("Export", Icon(h, ArrowDown01Icon, "ui-icon-sm")),
      entries: [
        { value: "png", label: "PNG image", message: PageMessage.Exported({ format: "png" }) },
        {
          value: "ogproj",
          label: "Project file",
          message: PageMessage.Exported({ format: "ogproj" }),
        },
      ],
      onOpen: PageMessage.OpenedExport(),
      onClose: PageMessage.ClosedExport(),
    }),
  );

const stageView = (h: H, { project, selected }: Editor, model: PageModel) => {
  const scale = scaleOf(model, project);
  return FileDrop(h, {
    key: "stage",
    props: { accept: ["image/*"], multiple: true },
    onEmit: {
      Picked: ({ files }) => PageMessage.ChoseImages({ files }),
      Rejected: () => PageMessage.RejectedDrop(),
    },
    view: (fileDrop) =>
      fileDrop.root(h.div.class("canvas-stage")).children(
        h.div
          .class("canvas-scroller")
          .attr("data-stage", "")
          .onMount(Measure().pipe(Mount.map((size) => PageMessage.MeasuredStage({ size }))))
          .children(
            h.div
              .class("canvas-sheet")
              .style({
                width: `${Math.round(project.width * scale)}px`,
                height: `${Math.round(project.height * scale)}px`,
              })
              .onMount(
                Stage({ project, selected, scale, tool: model.tool }).pipe(
                  Mount.map((event) => PageMessage.ReportedStage({ event })),
                ),
              ),
          ),
        fileDrop.dragOver && h.p.class("canvas-drop").children("Drop images to add them as layers"),
        h.div
          .class("canvas-zoom")
          .attrs({ role: "group", "aria-label": "Zoom" })
          .children(
            iconButton(h, hinted("zoomOut"), MinusSignIcon, pressed("zoomOut")),
            h.button
              .class("ui-segment")
              .attrs({ type: "button", title: hinted("zoomFit") })
              .on("click", pressed("zoomFit"))
              .children(`${Math.round(scale * 100)}%`),
            iconButton(h, hinted("zoomIn"), Add01Icon, pressed("zoomIn")),
          ),
      ),
  });
};

const helpView = (h: H, isOpen: boolean) =>
  Dialog(h, {
    key: "help",
    props: { open: isOpen },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => PageMessage.ClosedHelp(),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div.class("ui-contents").children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(h.div)?.class("site-dialog-backdrop"),
          dialog
            .viewport(h.div)
            .class("site-dialog-viewport")
            .children(
              dialog
                .popup(h.div)
                .class("site-dialog canvas-help")
                .children(
                  dialog.title(h.h2).children(labelOf("help")),
                  h.div
                    .class("canvas-help-groups")
                    .children(
                      shortcutGroups.map(({ label, actions }) =>
                        h.section
                          .key(label)
                          .children(
                            h.h3.children(label),
                            h.dl.children(
                              actions.map((action) =>
                                h.div
                                  .key(action)
                                  .children(
                                    h.dt.children(labelOf(action)),
                                    h.dd.children(Hotkeys.Kbd(h, keysOf(action))),
                                  ),
                              ),
                            ),
                          ),
                      ),
                    ),
                  h.div
                    .class("site-dialog-actions")
                    .children(
                      dialog
                        .close(h.button)
                        .class("ui-button")
                        .attr("type", "button")
                        .children("Close"),
                    ),
                ),
            ),
        ),
      ),
  });

const noticeView = (h: H, title: string, detail: string) =>
  h.div
    .class("flex h-full min-h-0 flex-col")
    .children(
      h.div
        .class("canvas-notice min-h-0 flex-1")
        .children(
          h.h1.children(title),
          h.p.children(detail),
          h.a
            .class("ui-button")
            .attr("href", hrefOf(SiteRoute.Canvases()))
            .children("All canvases"),
        ),
      SiteFooter(h),
    );

export const CanvasPage = Html.component({
  name: "CanvasPage",
  props: Schema.Struct({
    /** Prefixes its element ids, so a canvas can show in several tabs at once. */
    scope: Schema.String,
    id: Schema.String,
    /** Whether the shortcuts are this tab's. */
    isFocused: Schema.Boolean,
  }),
  model: PageModel,
  message: PageMessage,
  events: PageEvents,
  reads: {
    canvas: { provider: OpenedCanvas, select: (_model, props) => props.id },
  },
})
  .make({
    init: ($) =>
      $.set({
        pane: null,
        stage: null,
        zoom: null,
        tool: "select",
        renaming: null,
        isExportOpen: false,
        isHelpOpen: false,
      }).run(OpenCanvas.make({ id: $.props.id }).pipe(Command.asNoop)),
    update: {
      Edited: ($, { edit }) => $.run(save($.props.id, edit)),
      FailedSave: ($) =>
        $.send(
          ToastProvider,
          failure("This canvas isn’t being saved: the browser’s storage is full or blocked"),
        ),
      Failed: ($, { title }) => $.send(ToastProvider, failure(title)),
      MeasuredPane: ($, { size }) => $.evolve({ pane: size }),
      MeasuredStage: ($, { size }) => $.evolve({ stage: size }),
      ReportedStage: ($, { event }) => {
        const { id: canvas } = $.props;
        return StageEvent.match(event, {
          Selected: ({ id }) => $.run(save(canvas, Edit.Selected({ id }))),
          Moved: ({ id, patch }) =>
            $.run(save(canvas, Edit.Patched({ id, patch, isRunning: false }))),
          Typed: ({ id, text }) =>
            $.run(save(canvas, Edit.Patched({ id, patch: { text }, isRunning: true }))),
          FinishedTyping: () => $.run(save(canvas, Edit.Settled())),
          PickedColor: ({ color }) => {
            const editor = editorIn($.reads.canvas);
            const id = editor && paintable(editor);
            return id === undefined
              ? $.model
              : $.evolve({ tool: "select" }).run(
                  save(canvas, Edit.Patched({ id, patch: { fill: color }, isRunning: false })),
                );
          },
        });
      },
      Pressed: ($, { action }) => {
        const editor = editorIn($.reads.canvas);
        if (editor === undefined) {
          return $.model;
        }
        const { project, selected } = editor;
        const { id: canvas } = $.props;
        const layer = layerOf(project, selected);
        /** Edits the selected layer. */
        const onLayer = (edit: (id: string) => Edit) =>
          layer === undefined ? $.model : $.run(save(canvas, edit(layer.id)));
        switch (action) {
          case "select":
          case "hand":
            return $.evolve({ tool: action });
          case "pipette":
            return paintable(editor) === undefined ? $.model : $.evolve({ tool: action });
          case "text":
            return $.evolve({ tool: "select" }).run(save(canvas, Edit.AddedText()));
          case "shape":
            return $.evolve({ tool: "select" }).run(save(canvas, Edit.AddedShape()));
          case "image":
            return $.run(pickImages);
          case "undo":
            return $.run(save(canvas, Edit.Undid()));
          case "redo":
            return $.run(save(canvas, Edit.Redid()));
          case "duplicate":
            return onLayer((id) => Edit.Duplicated({ id }));
          case "remove":
            return onLayer((id) => Edit.Removed({ id }));
          case "center":
            return onLayer((id) => Edit.Centered({ id }));
          case "visibility":
            return onLayer((id) =>
              Edit.Patched({ id, patch: { visible: layer?.visible !== true }, isRunning: false }),
            );
          case "rename":
            return layer === undefined || layer.locked ? $.model : $.evolve({ renaming: layer.id });
          case "create":
            return $.run(
              CreateCanvas.make({}).pipe(
                Command.match({
                  onSuccess: (id) => PageMessage.OpenedCanvas({ id }),
                  onFailure: () => PageMessage.Failed({ title: "The canvas could not be created" }),
                }),
              ),
            );
          case "import":
            return $.run(pickProject);
          case "png":
            return $.run(download(project, "png"));
          case "project":
            return $.run(download(project, "ogproj"));
          case "zoomIn":
          case "zoomOut":
            return $.evolve({ zoom: zoomed($.model, project, zooms[action]) });
          case "zoomFit":
            return $.evolve({ zoom: null });
          case "help":
            return $.evolve({ isHelpOpen: true });
        }
      },
      ChoseImages: ($, { files }) =>
        files.length === 0
          ? $.model
          : $.evolve({ tool: "select" }).run(
              AddImages.make({ id: $.props.id, files }).pipe(
                Command.match({
                  onSuccess: (added) => PageMessage.AddedImages(added),
                  onFailure: () => PageMessage.FailedSave(),
                }),
              ),
            ),
      AddedImages: ($, { skipped }) =>
        skipped === 0
          ? $.model
          : $.send(
              ToastProvider,
              failure(
                `${skipped === 1 ? "One file" : `${skipped} files`} could not be added: use PNG, JPEG, WebP, GIF, AVIF or SVG images`,
              ),
            ),
      RejectedDrop: ($) => $.send(ToastProvider, failure("Only images can be dropped here")),
      ChoseProject: ($, { files: [file] }) =>
        file === undefined
          ? $.model
          : $.run(
              ImportCanvas.make({ file }).pipe(
                Command.match({
                  onSuccess: (id) => PageMessage.OpenedCanvas({ id }),
                  onFailure: () =>
                    PageMessage.Failed({ title: `${file.name} isn’t a canvas that can be opened` }),
                }),
              ),
            ),
      AddedFont: ($, { font: { file, ...options } }) => {
        const selected = editorIn($.reads.canvas)?.selected ?? null;
        return selected === null
          ? $.model
          : $.run(
              AddFont.make({ id: $.props.id, layer: selected, file, options }).pipe(
                Command.match({
                  onSuccess: () => Component.noop,
                  onFailure: () =>
                    PageMessage.Failed({
                      title: `${file.name} isn’t a font this browser can load`,
                    }),
                }),
              ),
            );
      },
      Exported: ($, { format }) => {
        const editor = editorIn($.reads.canvas);
        return editor === undefined ? $.model : $.run(download(editor.project, format));
      },
      OpenedCanvas: ($, { id }) =>
        $.emit(
          PageEvents.Navigated({
            href: hrefOf(SiteRoute.Canvas({ params: { id } })),
            isNewTab: true,
          }),
        ),
      ChangedRenaming: ($, { id }) => $.evolve({ renaming: id }),
      OpenedExport: ($) => $.evolve({ isExportOpen: true }),
      ClosedExport: ($) => $.evolve({ isExportOpen: false }),
      ClosedHelp: ($) => $.evolve({ isHelpOpen: false }),
    },
    // With no open canvas, `Pressed` ignores them.
    subscriptions: ({ model, props }) =>
      props.isFocused && isRoomy(model) && !model.isHelpOpen
        ? [
            Subscription.make(
              "canvas-chords",
              Hotkeys.stream<PageMessage>({ bindings: chordBindings(pressed) }),
            ),
            HtmlSubscription.shortcuts(characterRows(pressed)),
          ]
        : [],
    view: (h, model) => {
      const { scope } = h.props;
      const opened = h.reads.canvas;
      const editor = editorIn(opened);
      const body = () => {
        if (opened._tag === "Missing") {
          return noticeView(
            h,
            "This canvas isn’t here",
            "Canvases stay in the browser that made them, until they are deleted there.",
          );
        }
        if (opened._tag === "Failed") {
          return noticeView(h, "This canvas didn’t load", "The browser’s storage can’t be read.");
        }
        if (editor === undefined || model.pane === null) {
          return h.div
            .class("flex h-full min-h-0 flex-col")
            .children(
              h.p.class("canvas-notice min-h-0 flex-1").children("Loading…"),
              SiteFooter(h),
            );
        }
        if (!isRoomy(model)) {
          return noticeView(
            h,
            "The editor needs more room",
            `Enlarge the window, collapse the sidebar or close the page beside this one: it needs ${MIN_PANE.width} × ${MIN_PANE.height} pixels.`,
          );
        }
        const { project, selected } = editor;
        return h.div.class("canvas-editor").children(
          headView(h, scope, project, model),
          toolsView(h, editor, model.tool),
          stageView(h, editor, model),
          h.div.class("canvas-dock").children(
            PropertiesPanel(h, {
              key: "properties",
              props: { scope, project, layer: layerOf(project, selected) },
              onEmit: {
                Edited: ({ edit }) => edited(edit),
                AddedFont: ({ font }) => PageMessage.AddedFont({ font }),
              },
            }),
            LayersPanel(h, {
              key: "layers",
              props: { scope, project, selected, renaming: model.renaming },
              onEmit: {
                Edited: ({ edit }) => edited(edit),
                PickedAddImage: () => pressed("image"),
                ChangedRenaming: ({ id }) => PageMessage.ChangedRenaming({ id }),
              },
            }),
          ),
          helpView(h, model.isHelpOpen),
        );
      };
      return h.div
        .class("canvas-page")
        .onMount(Measure().pipe(Mount.map((size) => PageMessage.MeasuredPane({ size }))))
        .children(body());
    },
  })
  .pipe(Component.provide(openGraphLayer));
