import { SectionTabs } from "@jfalava/ui-effect-ui/section-tabs";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

const titles = [
  {
    title: "Cat Transit",
    alias: "Neko Densha",
    cover: "cat-transit",
    author: "Rei Sato",
    rating: 92,
    first: 11,
    chapters: [
      "Night shift",
      "A one-way ticket",
      "Last stop",
      "Lost luggage",
      "The tunnel",
      "Home",
    ],
  },
  {
    title: "Low Orbit",
    alias: "Teikidō",
    cover: "low-orbit",
    author: "Mina Kuro",
    rating: 87,
    first: 4,
    chapters: ["Escape velocity", "The quiet side", "Earthrise", "Apogee", "Re-entry", "Landing"],
  },
  {
    title: "After Rain",
    alias: "Ame no Ato",
    cover: "after-rain",
    author: "Io Mori",
    rating: 95,
    first: 21,
    chapters: ["The forecast", "A borrowed umbrella", "Sunbreak", "Clear skies"],
  },
];
const statuses = ["Reading", "On hold", "Plan to read", "Dropped", "Re-reading", "Completed"];
const trackers = ["AniList", "MAL", "MangaDex"];
const fields = ["status", "score", "volumes"] as const;
const Field = Schema.Literals(fields);
const List = Schema.Struct({ status: Schema.String, score: Schema.String, volumes: Schema.String });
const Entry = Schema.Struct({
  chapter: Schema.Int,
  local: Schema.Int,
  list: List,
  admin: List,
  plugin: List,
  links: Schema.Array(Schema.String),
  history: Schema.Array(Schema.String),
});
const Screen = Schema.Literals(["detail", "library", "chapter", "menu", "manage"]);
const Model = Schema.Struct({
  entries: Schema.Array(Entry),
  index: Schema.Int,
  admin: Schema.Boolean,
  screen: Screen,
  reading: Schema.Int,
  browse: Schema.Boolean,
  filter: Schema.String,
  matching: Schema.String,
  notice: Schema.String,
});
const Message = UiSchema.TaggedEnum({
  Switched: { admin: Schema.Boolean },
  Opened: { screen: Screen },
  Browsed: { browse: Schema.Boolean },
  Filtered: { filter: Schema.String },
  Picked: { index: Schema.Int },
  Read: { chapter: Schema.Int },
  Finished: {},
  Marked: {},
  Edited: { admin: Schema.Boolean, field: Field, value: Schema.String },
  Saved: { admin: Schema.Boolean },
  Reverted: {},
  Matching: { name: Schema.String },
  Bound: {},
  Reset: {},
});
const defaults = { screen: "detail" as const, browse: false, matching: "", notice: "" };
const initial = () => ({
  ...defaults,
  admin: false,
  filter: "",
  index: 0,
  reading: 0,
  entries: titles.map(({ first }, index) => {
    const list = {
      status: index === 1 ? "On hold" : "Reading",
      score: String([8, 7, 9][index]),
      volumes: String(Math.floor(first / 5)),
    };
    return {
      chapter: first,
      local: first - 1,
      list,
      admin: list,
      plugin: list,
      links: [index === 1 ? "MAL" : "AniList", "MangaDex"],
      history: ["Linked · MangaDex by admin", "Created · Registry entry"],
    };
  }),
});
type RecordState = typeof Entry.Type;
const edit = (m: typeof Model.Type, change: (entry: RecordState) => Partial<RecordState>) => ({
  entries: m.entries.map((entry, index) =>
    index === m.index ? { ...entry, ...change(entry) } : entry,
  ),
});
const changes = (before: typeof List.Type, after: typeof List.Type) =>
  fields.filter((field) => before[field] !== after[field]);
const valid = (list: typeof List.Type) =>
  Number.isFinite(Number(list.score)) && Number(list.score) >= 0 && /^\d*$/u.test(list.volumes);

// Each editor only submits changed fields. Keep the other editor's unrelated draft edits.
const save = (entry: RecordState, admin: boolean, draft: typeof List.Type) => {
  const changed = changes(entry.list, draft);
  const other = admin ? "plugin" : "admin";
  const pending = { ...entry[other] };
  for (const field of changed) {
    pending[field] = draft[field];
  }
  const event = changed.map((k) => `${k}: ${draft[k] || "cleared"}`).join(", ");
  return {
    list: draft,
    admin: draft,
    plugin: draft,
    [other]: pending,
    history: event
      ? [`List state · ${event} by ${admin ? "admin" : "tracker"}`, ...entry.history.slice(0, 2)]
      : entry.history,
  };
};

export const Manifold = Html.component({
  name: "HomeManifold",
  props: Schema.Struct({}),
  model: Model,
  message: Message,
}).make({
  init: initial,
  update: {
    Switched: ($, { admin }) => $.evolve({ admin }),
    Opened: ($, { screen }) =>
      $.evolve({ screen, notice: "", ...edit($.model, (e) => ({ plugin: e.list })) }),
    Browsed: ($, { browse }) => $.evolve({ browse, matching: "" }),
    Filtered: ($, { filter }) => $.evolve({ filter }),
    Picked: ($, { index }) => $.evolve({ ...defaults, index }),
    Read: ($, { chapter }) => $.evolve({ screen: "chapter", reading: chapter }),
    Finished: ($) => {
      const m = $.model;
      const previous = m.entries[m.index]?.chapter ?? 0;
      return $.evolve({
        ...defaults,
        notice:
          m.reading < previous
            ? `Reread chapter ${m.reading}. Progress stays at ${previous}.`
            : `Manifold recorded chapter ${m.reading}.`,
        ...edit(m, (e) => ({
          chapter: Math.max(e.chapter, m.reading),
          local: Math.max(e.local, m.reading),
        })),
      });
    },
    Marked: ($) =>
      $.evolve({
        screen: "detail",
        notice: "Marked chapters through the tracked chapter as read.",
        ...edit($.model, (e) => ({ local: e.chapter })),
      }),
    Edited: ($, { admin, field, value }) =>
      $.evolve(
        edit($.model, (e) => {
          if (!admin && field === "status") {
            const updated = save(e, false, { ...e.list, status: value });
            return { ...updated, plugin: { ...e.plugin, status: value } };
          }
          const key = admin ? "admin" : "plugin";
          return { [key]: { ...e[key], [field]: value } };
        }),
      ),
    Saved: ($, { admin }) =>
      $.evolve({
        ...edit($.model, (e) => save(e, admin, admin ? e.admin : e.plugin)),
        notice: admin
          ? "Registry updated. Open MANIFOLD to see the details."
          : "Saved to the registry.",
        screen: admin ? $.model.screen : "detail",
      }),
    Reverted: ($) => $.evolve(edit($.model, (e) => ({ admin: e.list }))),
    Matching: ($, { name }) => $.evolve({ matching: name }),
    Bound: ($) => {
      const { matching } = $.model;
      return $.evolve({
        matching: "",
        ...edit($.model, (e) => {
          const linked = e.links.includes(matching);
          return {
            links: linked ? e.links.filter((t) => t !== matching) : [...e.links, matching],
            history: [
              `${linked ? "Unlinked" : "Linked"} · ${matching} by admin`,
              ...e.history.slice(0, 2),
            ],
          };
        }),
      });
    },
    Reset: ($) => $.set(initial()),
  },
  view: (h, m) => {
    const { entries, index, screen, reading, matching, filter } = m;
    const e = entries[index],
      book = titles[index];
    if (!e || !book) {
      return h.div;
    }
    const { title, cover, first, chapters } = book;
    const { chapter, list, links } = e;
    const last = first + chapters.length - 1,
      next = Math.min(chapter + 1, last);
    const start = Math.min(Math.max(first, chapter - 1), last - 2);
    const button = (text: string, message: typeof Message.Type, style = "", disabled = false) =>
      h.button.class(style).disabled(disabled).on("click", message).children(text);
    const row = (...items: ReadonlyArray<View.Input<typeof Message.Type, never>>) =>
      h.div.class("mf-row").children(...items);
    const select = (
      values: ReadonlyArray<string>,
      current: string,
      onChange: (value: string) => typeof Message.Type,
    ) =>
      h.select
        .value(current)
        .on("change", ({ value }) => onChange(value))
        .children(values.map((v) => h.option.key(v).attr("value", v).children(v)));
    const library = (admin: boolean) => {
      const rows = entries.map((item, i) => {
        const info = titles[i];
        if (!info || (admin && filter && item.links.includes(filter))) {
          return null;
        }
        return h.button
          .key(info.title)
          .class("mf-book")
          .on("click", Message.Picked({ index: i }))
          .children(
            h.span.class(`mf-cover ${info.cover}`),
            h.span.children(
              info.title,
              h.small.children(
                item.list.status,
                " · ",
                admin ? `${item.links.length} of 3 trackers` : info.alias,
              ),
            ),
            `Ch. ${item.chapter}`,
          );
      });
      return h.div.class("mf-library").children(
        row(
          h.h3.children(admin ? "Registry" : "Library"),
          button(
            "Done",
            admin ? Message.Browsed({ browse: false }) : Message.Opened({ screen: "detail" }),
          ),
        ),
        admin &&
          h.label.children(
            "Filter entries",
            select(
              ["All titles", ...trackers.map((t) => `missing:${t}`)],
              filter ? `missing:${filter}` : "All titles",
              (value) => Message.Filtered({ filter: value.split(":")[1] ?? "" }),
            ),
          ),
        rows.some(Boolean) ? rows : h.p.children("All sample titles have this tracker."),
      );
    };
    const editor = (admin: boolean) => {
      const draft = admin ? e.admin : e.plugin;
      const diff = changes(list, draft);
      return h.div.class("mf-card").children(
        h.h4.children(admin ? "List state" : "Entry details"),
        h.div.class("mf-fields").children(
          fields.map((field) => {
            const change = (value: string) => Message.Edited({ admin, field, value });
            return h.label.key(field).children(
              field === "status"
                ? admin
                  ? "Status"
                  : "Status · applies immediately"
                : field === "score"
                  ? "Score"
                  : "Volumes",
              field === "status"
                ? select(statuses, draft.status, change)
                : h.input
                    .attrs({ type: "number", min: "0", step: field === "score" ? "any" : "1" })
                    .value(draft[field])
                    .on("input", ({ value }) => change(value)),
            );
          }),
        ),
        !valid(draft)
          ? h.small.children("Use a nonnegative score and whole volumes.")
          : admin &&
              h.small.children(
                diff
                  .map((k) => `${k}: ${list[k] || "unset"} → ${draft[k] || "clear"}`)
                  .join(", ") || "No changes",
              ),
        row(
          admin && button("Revert", Message.Reverted(), "", !diff.length),
          button(
            admin ? "Save" : "Save details",
            Message.Saved({ admin }),
            "mf-main",
            !valid(draft) || (admin && !diff.length),
          ),
        ),
      );
    };
    const paperback = () => {
      if (screen === "library") {
        return library(false);
      }
      const close = button("Close", Message.Opened({ screen: "detail" }));
      return h.div.children(
        h.div
          .class("mf-hero")
          .children(
            button("‹ Library", Message.Opened({ screen: "library" }), "mf-back"),
            h.div.class("mf-cover"),
            h.h3.children(title),
            h.p.children(book.author),
            row(
              h.span.children(`★ ${book.rating}%`, h.small.children("Rating")),
              h.span.children("Ongoing", h.small.children("Status")),
            ),
            row(
              button(
                `${chapter === last ? "Reread" : "Continue"} · Ch. ${next}`,
                Message.Read({ chapter: next }),
                "mf-main",
              ),
              button("In Library", Message.Opened({ screen: "library" }), "mf-pill"),
            ),
          ),
        h.div.class("mf-tracking").children(
          h.h4.children("Tracking"),
          h.button
            .class("mf-track")
            .on("click", Message.Opened({ screen: "menu" }))
            .children(
              h.span.children("MANIFOLD", h.small.children(`Read to ${chapter} · ${list.status}`)),
              h.b.children(`✓ ${chapter} ›`),
            ),
          m.notice && h.p.attr("role", "status").children(m.notice),
        ),
        screen === "detail"
          ? h.div.class("mf-chapters").children(
              row(h.h4.children("Chapters"), h.small.children(`MangaDex · ${e.local} read`)),
              [start + 2, start + 1, start].map((n) =>
                h.button
                  .key(String(n))
                  .on("click", Message.Read({ chapter: n }))
                  .children(
                    h.span.children(
                      `Ch. ${n} · ${chapters[n - first]}`,
                      h.small.children(`Vol. ${Math.ceil(n / 5)} · MangaDex`),
                    ),
                    h.b.children(n <= e.local ? "✓" : "›"),
                  ),
              ),
            )
          : h.div
              .class("mf-sheet")
              .children(
                row(
                  h.h4.children(screen === "chapter" ? `MangaDex · Ch. ${reading}` : "MANIFOLD"),
                  close,
                ),
                screen === "chapter" && [
                  h.div
                    .class(`mf-page panel-${(reading - first) % 3}`)
                    .attrs({ role: "img", "aria-label": `${title}: ${chapters[reading - first]}` }),
                  button(`Finish chapter ${reading}`, Message.Finished(), "mf-main"),
                ],
                screen === "menu" && [
                  button(`Continue after chapter ${chapter}`, Message.Read({ chapter: next })),
                  button(`Mark read up to ${chapter}`, Message.Marked()),
                  button("Manage", Message.Opened({ screen: "manage" })),
                ],
                screen === "manage" && editor(false),
              ),
      );
    };
    const registry = () =>
      m.browse
        ? library(true)
        : h.div.children(
            button("Registry / Entry", Message.Browsed({ browse: true }), "mf-crumb"),
            h.h3.children(title),
            h.code.children(`a2e6145${index}-74b8-4e7a-a3f1-632d7d130986`),
            h.div
              .class("mf-card")
              .attr("role", "status")
              .children(
                row(h.h4.children("Progress"), h.small.children("Read-only")),
                h.strong.children(`Chapter ${chapter} · Volume ${Math.ceil(chapter / 5)}`),
                h.small.children("Read on MangaDex. Paperback reports progress."),
              ),
            editor(true),
            h.div.class("mf-card").children(
              row(h.h4.children("Trackers"), h.small.children(`${links.length} of 3`)),
              trackers.map((name, i) => {
                const linked = links.includes(name);
                return h.div
                  .key(name)
                  .class("mf-provider")
                  .children(
                    row(
                      name,
                      h.small.children(
                        linked
                          ? [String(12_458 + index), String(7412 + index), `af09b${index}0c`][i]
                          : "Not linked",
                      ),
                      i === 2
                        ? h.small.children("Source")
                        : button(linked ? "Unlink" : "Find", Message.Matching({ name })),
                    ),
                    matching === name &&
                      h.div.children(
                        linked ? `Unlink ${name}?` : `${book.alias} · ${title}`,
                        row(
                          button("Cancel", Message.Matching({ name: "" })),
                          button(linked ? "Unlink" : "Bind", Message.Bound(), "mf-main"),
                        ),
                      ),
                  );
              }),
            ),
            h.div.class("mf-card").children(
              h.h4.children("History"),
              e.history.map((event) => h.small.children(event)),
            ),
          );
    return h.div
      .class(`manifold ${cover}`)
      .attr("data-view", m.admin ? "admin" : "plugin")
      .children(
        h.p.children("Finish a chapter in Paperback, then check the registry."),
        SectionTabs(h, {
          label: "Manifold view",
          current: m.admin ? "admin" : "plugin",
          buttons: [
            { id: "plugin", label: "Paperback", onSelect: Message.Switched({ admin: false }) },
            { id: "admin", label: "Admin registry", onSelect: Message.Switched({ admin: true }) },
          ],
        }),
        h.div
          .class("mf-panes")
          .children(
            h.div
              .class("mf-plugin")
              .children(h.h4.children("Paperback"), h.div.class("mf-phone").children(paperback())),
            h.div
              .class("mf-admin")
              .children(
                h.h4.children("Admin registry"),
                h.div.class("mf-entry").children(registry()),
              ),
          ),
        row(
          h.small.children("Sample data · No accounts connected"),
          button("Reset demo", Message.Reset()),
        ),
      );
  },
});
