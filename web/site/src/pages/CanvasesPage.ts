import Copy01Icon from "@hugeicons/core-free-icons/Copy01Icon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Toast } from "@jfalava/ui-effect-ui/toast";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";
import { AlertDialog, ToastProvider } from "effect/ui/kit";

import { GetCanvases } from "../data.ts";
import { SiteFooter } from "../Footer.ts";
import {
  CreateCanvas,
  DeleteCanvas,
  DuplicateCanvas,
  ImportCanvas,
  openGraphLayer,
} from "../opengraph/commands.ts";
import { SiteRoute, hrefOf } from "../routes.ts";

import { iconButton } from "./canvas/controls.ts";

/** The OpenGraph canvases saved in this browser: open, add, copy or delete one. */

type Canvas = (typeof GetCanvases.success.Type)["canvases"][number];

const Named = { id: Schema.String, name: Schema.String };

const CanvasesMessage = UiSchema.TaggedEnum({
  ClickedNew: {},
  ClickedImport: {},
  ChoseProject: { files: Schema.Array(Schema.instanceOf(File)) },
  ClickedDuplicate: { id: Schema.String },
  /** Saved a new canvas, which opens. */
  Created: { id: Schema.String },
  ClickedDelete: Named,
  CanceledDelete: {},
  ConfirmedDelete: {},
  Failed: { title: Schema.String },
});
type CanvasesMessage = typeof CanvasesMessage.Type;

const CanvasesEvents = UiSchema.TaggedEnum({
  Navigated: { href: Schema.String, isNewTab: Schema.Boolean },
});

type H = Html.H<CanvasesMessage>;

const canvasHref = (id: string) => hrefOf(SiteRoute.Canvas({ params: { id } }));

/** The browser alone renders the list, so its own time zone and language are safe here. */
const edited = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

const columnsFor = (h: H): ReadonlyArray<LedgerColumn<Canvas, CanvasesMessage>> => [
  {
    id: "name",
    heading: "Name",
    isRowHeader: true,
    className: "w-full max-w-0 truncate font-medium",
    cell: ({ id, name }) => h.a.attr("href", canvasHref(id)).children(name),
  },
  {
    id: "size",
    heading: "Size",
    className: "whitespace-nowrap text-muted-foreground tabular-nums @max-xl:hidden",
    cell: ({ width, height }) => `${width} × ${height}`,
  },
  {
    id: "layers",
    heading: "Layers",
    align: "end",
    className: "text-muted-foreground tabular-nums @max-xl:hidden",
    cell: ({ layers }) => String(layers),
  },
  {
    id: "edited",
    heading: "Edited",
    className: "whitespace-nowrap text-muted-foreground @max-md:hidden",
    cell: ({ updatedAt }) => edited.format(updatedAt),
  },
  {
    id: "actions",
    heading: "Actions",
    isHeadingHidden: true,
    cell: ({ id, name }) =>
      h.div
        .class("flex justify-end gap-1")
        .children(
          iconButton(h, `Duplicate ${name}`, Copy01Icon, CanvasesMessage.ClickedDuplicate({ id })),
          iconButton(
            h,
            `Delete ${name}`,
            Delete02Icon,
            CanvasesMessage.ClickedDelete({ id, name }),
          ),
        ),
  },
];

/** What to do once a command that saves a new canvas ends. */
const opening = (title: string) => ({
  onSuccess: (id: string) => CanvasesMessage.Created({ id }),
  onFailure: () => CanvasesMessage.Failed({ title }),
});

const confirmView = (h: H, deleting: typeof CanvasesMessage.cases.ClickedDelete.Type | null) =>
  AlertDialog(h, {
    key: "delete",
    props: { open: deleting !== null },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => CanvasesMessage.CanceledDelete(),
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
                .class("site-dialog")
                .children(
                  dialog.title(h.h2).children(`Delete ${deleting?.name ?? "this canvas"}?`),
                  dialog
                    .description(h.p)
                    .children(
                      "Its layers go with it, and the images and fonts no other canvas uses. This can’t be undone.",
                    ),
                  h.div
                    .class("site-dialog-actions")
                    .children(
                      dialog
                        .initialFocus(dialog.close(h.button))
                        .class("ui-button")
                        .attr("type", "button")
                        .children("Cancel"),
                      h.button
                        .class("ui-button")
                        .attrs({ type: "button", "data-variant": "destructive" })
                        .on("click", CanvasesMessage.ConfirmedDelete())
                        .children("Delete canvas"),
                    ),
                ),
            ),
        ),
      ),
  });

export const CanvasesPage = Html.component({
  name: "CanvasesPage",
  props: Schema.Struct({
    /** Whether the page's tab is on screen. The list is read again each time it is. */
    isShown: Schema.Boolean,
  }),
  model: Schema.Struct({ deleting: Schema.NullOr(CanvasesMessage.cases.ClickedDelete) }),
  message: CanvasesMessage,
  events: CanvasesEvents,
  queries: {
    canvases: { query: GetCanvases, args: ({ props }) => (props.isShown ? {} : undefined) },
  },
})
  .make({
    init: () => ({ deleting: null }),
    update: {
      ClickedNew: ($) =>
        $.run(
          CreateCanvas.make({}).pipe(Command.match(opening("The canvas could not be created"))),
        ),
      ClickedImport: ($) =>
        $.run(
          HtmlFiles.pick(({ files }) => CanvasesMessage.ChoseProject({ files }), {
            accept: [".ogproj"],
          }),
        ),
      ChoseProject: ($, { files: [file] }) =>
        file === undefined
          ? $.model
          : $.run(
              ImportCanvas.make({ file }).pipe(
                Command.match(opening(`${file.name} isn’t a canvas that can be opened`)),
              ),
            ),
      ClickedDuplicate: ($, { id }) =>
        $.run(
          DuplicateCanvas.make({ id }).pipe(
            Command.match({
              onSuccess: () => Component.noop,
              onFailure: () =>
                CanvasesMessage.Failed({ title: "The canvas could not be duplicated" }),
            }),
          ),
        ),
      Created: ($, { id }) =>
        $.emit(CanvasesEvents.Navigated({ href: canvasHref(id), isNewTab: false })),
      ClickedDelete: ($, deleting) => $.set({ deleting }),
      CanceledDelete: ($) => $.set({ deleting: null }),
      ConfirmedDelete: ($) =>
        $.model.deleting === null
          ? $.model
          : $.set({ deleting: null }).run(
              DeleteCanvas.make({ id: $.model.deleting.id }).pipe(
                Command.match({
                  onSuccess: () => Component.noop,
                  onFailure: () =>
                    CanvasesMessage.Failed({ title: "The canvas could not be deleted" }),
                }),
              ),
            ),
      Failed: ($, { title }) =>
        $.send(
          ToastProvider,
          Toast.RequestedAdd({ toast: { id: "opengraph", title, type: "error" } }),
        ),
    },
    view: (h, model) => {
      const { canvases: result } = h.queries;
      const found = Option.getOrUndefined(AsyncResult.value(result));
      const unreadable = found?.unreadable ?? 0;
      return h.div.class("flex h-full min-h-0 flex-col").children(
        h.header
          .class("flex flex-wrap items-center gap-2 border-b border-border px-3 py-2")
          .children(
            h.h1.class("sr-only").children("OpenGraph canvases"),
            h.button
              .class("ui-button")
              .attrs({ type: "button", "data-variant": "primary" })
              .on("click", CanvasesMessage.ClickedNew())
              .children("New canvas"),
            h.button
              .class("ui-button")
              .attr("type", "button")
              .on("click", CanvasesMessage.ClickedImport())
              .children("Import"),
            h.p
              .class("text-xs text-muted-foreground @2xl:ml-auto")
              .children(
                unreadable === 0
                  ? "Canvases stay in this browser. Export one to keep a copy."
                  : `${unreadable === 1 ? "One saved canvas" : `${unreadable} saved canvases`} can’t be read, and stay as they are.`,
              ),
          ),
        h.div.class("site-scroll").children(
          Ledger<Canvas, CanvasesMessage, string>(h, {
            label: "Canvases",
            columns: columnsFor(h),
            rows: found?.canvases ?? [],
            rowId: (canvas) => canvas.id,
            empty: AsyncResult.isFailure(result)
              ? "The canvases can’t be read: the browser’s storage is blocked."
              : found === undefined
                ? "Loading…"
                : "No canvases yet.",
            className: "canvas-list",
          }),
          SiteFooter(h),
        ),
        confirmView(h, model.deleting),
      );
    },
  })
  .pipe(Component.provide(openGraphLayer));
