import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import type { IconData } from "@jfalava/ui-effect-ui/icon";
import { Toast } from "@jfalava/ui-effect-ui/toast";
import { blobatarUri } from "blobatar/uri";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

import { SiteRoute, hrefOf } from "../../routes.ts";

/** What Keweke's pages share. */

/** A notice under one id, so the next one takes its place. */
export const notice = (title: string, isError = false) =>
  Toast.RequestedAdd({
    toast: { id: "keweke", title, ...(isError ? { type: "error" } : undefined) },
  });

/** A user's picture, drawn from who they are: another name draws another one. */
export const avatar = <M>(
  h: Html.H<M>,
  { id, username }: Readonly<{ id: string; username: string | null }>,
  size: number,
) =>
  h.img.class("keweke-avatar").attrs({
    src: blobatarUri(id + (username ?? "")),
    alt: "",
    width: String(size),
    height: String(size),
  });

/** The way back to the lists in the installed app, which has no sidebar (installed.ts). */
export const backLink = <M>(h: Html.H<M>, label: string) =>
  h.a
    .class("ui-icon-button keweke-back")
    .attrs({ href: hrefOf(SiteRoute.KewekeLists()), "aria-label": label, title: label })
    .children(Icon(h, ArrowLeft01Icon, "ui-icon-sm"));

/** A button with an icon before its words. */
export const labeled = <M>(h: Html.H<M>, icon: IconData, label: string, message: M) =>
  h.button
    .class("ui-button")
    .attr("type", "button")
    .on("click", message)
    .children(Icon(h, icon, "ui-icon-sm"), label);

/** A dialog over the page: its title, then `children`, which ends in its actions. */
export const dialogView = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  config: Readonly<{
    key: string;
    isOpen: boolean;
    title: string;
    onClose: M;
    className?: string;
    children: C;
  }>,
) =>
  Dialog(h, {
    key: config.key,
    props: { open: config.isOpen },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => config.onClose,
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
                .class("site-dialog", config.className)
                .children(dialog.title(h.h2).children(config.title), config.children),
            ),
        ),
      ),
  });

/** A dialog's last row: a way out, then what it is for. */
export const actionsView = <M>(
  h: Html.H<M>,
  cancel: Readonly<{ label: string; message: M }>,
  action?: Readonly<{
    label: string;
    message: M;
    variant: "primary" | "destructive";
    isDisabled?: boolean;
  }>,
) =>
  h.div.class("site-dialog-actions").children(
    h.button
      .class("ui-button")
      .attr("type", "button")
      .on("click", cancel.message)
      .children(cancel.label),
    action !== undefined &&
      h.button
        .class("ui-button")
        .attrs({ type: "button", "data-variant": action.variant })
        .disabled(action.isDisabled === true)
        .on("click", action.message)
        .children(action.label),
  );
