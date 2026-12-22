import { identityIdSchema } from "@jfa.dev/common/identities";
import { listIdSchema } from "@jfa.dev/common/lists";
import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Effect, Schema } from "effect";
import { Head, UiSchema } from "effect/ui";
import { Html, HtmlHead, HtmlServer } from "effect/ui/html";

import { SiteRoute, hrefOf } from "../routes.ts";

import { deleteAsAdmin, isAdmin, readOverview } from "./server/admin.ts";
import type { Overview } from "./server/admin.ts";

/**
 * Keweke's admin page: every user and published list, to delete. It is a page of its own rather
 * than a tab, because Cloudflare Access guards its address and only sees whole page loads. It
 * runs no script: its buttons are forms.
 */

export const ADMIN_PATH = "/keweke/admin";

const Deletion = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("user"), id: identityIdSchema }),
  Schema.Struct({ kind: Schema.Literal("list"), id: listIdSchema }),
]);

type H = Html.H<never>;

/** Opens to the button that deletes, so one click never does. */
const deleteView = (h: H, kind: "user" | "list", id: string, label: string) =>
  h.details
    .class("keweke-admin-delete")
    .children(
      h.summary.class("ui-button").attr("data-size", "sm").children("Delete"),
      h.form
        .attrs({ method: "post", action: ADMIN_PATH })
        .children(
          h.input.attrs({ type: "hidden", name: "kind", value: kind }),
          h.input.attrs({ type: "hidden", name: "id", value: id }),
          h.button
            .class("ui-button")
            .attrs({ type: "submit", "data-size": "sm", "data-variant": "destructive" })
            .children(label),
        ),
    );

const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "Europe/Madrid" });
const dayOf = (iso: string) => day.format(new Date(iso));

const quiet = "whitespace-nowrap text-muted-foreground";

const userColumns = (h: H): ReadonlyArray<LedgerColumn<Overview["users"][number], never>> => [
  {
    id: "user",
    heading: "User",
    isRowHeader: true,
    className: "font-medium",
    cell: ({ username, userId }) =>
      h.div.children(
        username,
        h.div
          .class("font-mono text-xs font-normal break-all text-muted-foreground")
          .children(userId),
      ),
  },
  {
    id: "devices",
    heading: "Devices",
    className: quiet,
    cell: ({ devices, activeDevices }) => `${activeDevices} active of ${devices}`,
  },
  {
    id: "created",
    heading: "Created",
    className: quiet,
    cell: ({ createdAt }) => dayOf(createdAt),
  },
  {
    id: "actions",
    heading: "Actions",
    isHeadingHidden: true,
    cell: ({ userId, username }) =>
      deleteView(h, "user", userId, `Delete ${username} and their lists`),
  },
];

const listColumns = (
  h: H,
  { users }: Overview,
): ReadonlyArray<LedgerColumn<Overview["lists"][number], never>> => [
  {
    id: "list",
    heading: "List",
    isRowHeader: true,
    className: "font-medium",
    cell: ({ title, alias, listId }) =>
      h.a
        .attr(
          "href",
          hrefOf(SiteRoute.KewekeList({ params: { address: alias ?? listId }, search: {} })),
        )
        .children(title),
  },
  {
    id: "owner",
    heading: "Owner",
    className: quiet,
    cell: ({ ownerUserId }) => users.find(({ userId }) => userId === ownerUserId)?.username ?? "—",
  },
  {
    id: "items",
    heading: "Items",
    className: quiet,
    cell: ({ itemCount, completedCount }) => `${completedCount} done of ${itemCount}`,
  },
  {
    id: "updated",
    heading: "Updated",
    className: quiet,
    cell: ({ updatedAt, revision }) => `${dayOf(updatedAt)} · rev ${revision}`,
  },
  {
    id: "actions",
    heading: "Actions",
    isHeadingHidden: true,
    cell: ({ listId, title }) => deleteView(h, "list", listId, `Delete ${title} for everyone`),
  },
];

const pageOf = (overview: Overview) =>
  Html.component({
    name: "KewekeAdmin",
    model: Schema.Struct({}),
    message: UiSchema.TaggedEnum({}),
  }).make({
    init: () => ({}),
    update: {},
    head: () => [
      HtmlHead.lang("en"),
      Head.title("Admin · KEWEKE by JFA"),
      HtmlHead.meta({ name: "robots", content: "noindex" }),
    ],
    view: (h) =>
      h.main.class("keweke-admin").children(
        h.h1.children("KEWEKE admin"),
        h.h2.children(`Users (${overview.users.length})`),
        Ledger<Overview["users"][number], never, string>(h, {
          label: "Users",
          columns: userColumns(h),
          rows: overview.users,
          rowId: ({ userId }) => userId,
          empty: "No remote users yet.",
        }),
        h.h2.children(`Lists (${overview.lists.length})`),
        Ledger<Overview["lists"][number], never, string>(h, {
          label: "Lists",
          columns: listColumns(h, overview),
          rows: overview.lists,
          rowId: ({ listId }) => listId,
          empty: "No published lists yet.",
        }),
      ),
  });

const noStore = { "cache-control": "no-store" };

const remove = async (request: Request, env: Cloudflare.Env): Promise<Response> => {
  const form = await request.formData();
  const deletion = Schema.decodeUnknownResult(Deletion)(Object.fromEntries(form));
  if (deletion._tag === "Failure") {
    return new Response("Bad request", { status: 400, headers: noStore });
  }
  const { kind, id } = deletion.success;
  return (await deleteAsAdmin(env, kind, id))
    ? new Response(null, { status: 303, headers: { ...noStore, location: ADMIN_PATH } })
    : new Response(`The ${kind} could not be deleted.`, { status: 409, headers: noStore });
};

export const answerAdmin = async (
  request: Request,
  env: Cloudflare.Env & Readonly<{ ASSETS: Fetcher }>,
): Promise<Response> => {
  if (!(await isAdmin(request, env))) {
    return new Response("Only the owner can open this page.", { status: 403, headers: noStore });
  }
  const { origin } = new URL(request.url);
  if (request.method === "POST") {
    // Another site could send the owner's browser here with a form of its own.
    return request.headers.get("origin") === origin
      ? remove(request, env)
      : new Response("Forbidden", { status: 403, headers: noStore });
  }
  const [overview, template] = await Promise.all([
    readOverview(env),
    env.ASSETS.fetch(new URL("/", origin)).then((response) => response.text()),
  ]);
  const rendered = await Effect.runPromise(HtmlServer.renderToHtml(pageOf(overview), {}));
  // The page takes the site's styles and none of its scripts.
  const styled = template.replaceAll(
    /<script\b[^>]*>\s*<\/script>|<link rel="modulepreload"[^>]*>/g,
    "",
  );
  return new Response(HtmlServer.document(styled, rendered), {
    headers: { ...noStore, "content-type": "text/html; charset=utf-8" },
  });
};
