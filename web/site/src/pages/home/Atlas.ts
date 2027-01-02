import Download01Icon from "@hugeicons/core-free-icons/Download01Icon";
import ShuffleIcon from "@hugeicons/core-free-icons/ShuffleIcon";
import SlidersHorizontalIcon from "@hugeicons/core-free-icons/SlidersHorizontalIcon";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import { Effect, Queue, Schema, Stream } from "effect";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { atlasMarks, atlasSymbol } from "../../atlas.ts";

const inks = [
  { name: "Plum", paper: "#412053", ink: "#ffe4b2", sun: "#ff795e" },
  { name: "Atlantic", paper: "#0c3148", ink: "#b0ede0", sun: "#ffac41" },
  { name: "Saffron", paper: "#ffc75c", ink: "#432342", sun: "#fa6047" },
  { name: "Linen", paper: "#f6edda", ink: "#1e3443", sun: "#ef533e" },
];
const faces = ["IBM Plex Sans", "Zilla Slab", "Google Sans Code"];
const design = {
  title: Schema.String,
  face: Schema.String,
  weight: Schema.Int,
  waves: Schema.Int,
  palette: Schema.Int,
  mark: Schema.String,
};
const Design = Schema.Struct(design);
const original = {
  title: "",
  face: "IBM Plex Sans",
  weight: 580,
  waves: 21,
  palette: 0,
  mark: atlasSymbol.id,
};
const featured = [atlasSymbol.id, "star", "moon", "ornithopter", "galaxy", "sandworm"];
const Panel = Schema.Literals(["gallery", "customize", "download"]);

const markOf = (id: string) => atlasMarks.find((mark) => mark.id === id) ?? atlasSymbol;

const editions = Stream.callback<"day" | "night">((queue) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const root = document.documentElement;
      const report = () => Queue.offerUnsafe(queue, root.dataset.mode === "dark" ? "day" : "night");
      const observer = new MutationObserver(report);
      observer.observe(root, { attributes: true, attributeFilter: ["data-mode"] });
      report();
      return observer;
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  ),
);

// Phase is measured from the mark, so crests stay anchored when the line count changes.
const contours = {
  tide: (p: number, t: number) => 76 * Math.sin(p + 3 * t) + 25 * Math.sin(1.7 * p - 5 * t),
  fold: (p: number, t: number) => 62 * Math.asin(Math.cos(p + 2 * t)) - 30 * Math.sin(p - 4 * t),
  wake: (p: number, t: number) =>
    95 * Math.cos(1.8 * Math.sqrt(Math.abs(p)) + 5 * t) + 30 * Math.sin(3 * p),
  vortex: (p: number, t: number) => -55 * Math.sin(p + 4 * t),
  dune: (p: number, t: number) =>
    112 * Math.abs(Math.cos(p / 2 + 2 * t)) - 55 + 35 * Math.sin(p + 5 * t),
  pulse: (p: number, t: number) => 74 * Math.cos(p - 3 * t) * Math.cos(0.36 * p + 2 * t),
};

const paint = (
  ctx: CanvasRenderingContext2D,
  config: typeof Design.Type,
  stamp: HTMLImageElement | undefined,
) => {
  const { title, face, weight, waves, palette } = config;
  const colours = inks[palette];
  if (!colours) {
    return;
  }
  const { paper, ink, sun } = colours;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1520, 800);
  const { terrain, wavelength } = markOf(config.mark);
  const contour = contours[terrain];
  const cx = 1210;
  const cy = 340;
  // Set the lower edge of the disc behind the first ridge.
  ctx.strokeStyle = sun;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 171, 0, Math.PI * 2);
  ctx.stroke();
  if (stamp) {
    ctx.drawImage(stamp, cx - 150, cy - 150, 300, 300);
  } else {
    ctx.fillStyle = sun;
    ctx.fill();
  }
  // Occlude the previous contour with paper, as on a two-ink print.
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.min(7, 112 / waves);
  ctx.lineJoin = "round";
  for (let row = 0; row < waves; row++) {
    const t = row / waves;
    ctx.beginPath();
    for (let x = -8; x <= 1728; x += 4) {
      const dx = x - cx;
      const phase = (dx * 2 * Math.PI) / wavelength;
      const horizon = Math.exp(-((dx / 220) ** 2)) * (1 - t);
      const y = 490 + t * 400 + contour(phase, t) * (1 - horizon) - 34 * horizon;
      if (terrain === "vortex") {
        // Twist the contour itself around the same centre as the spiral.
        const dy = y - cy;
        const angle = -1.5 * Math.exp(-(dx * dx + dy * dy) / 95_000);
        ctx.lineTo(
          cx + dx * Math.cos(angle) - dy * Math.sin(angle),
          cy + dx * Math.sin(angle) + dy * Math.cos(angle),
        );
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.lineTo(1728, 1050);
    ctx.lineTo(-8, 1050);
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.font = '400 32px "Google Sans Code"';
  ctx.fillText(`jfa.dev   /   ${face} ${weight}`, 62, 70);
  ctx.textAlign = "right";
  ctx.fillText(`Nº ${String(waves).padStart(2, "0")}`, 1458, 70);
  ctx.textAlign = "left";
  ctx.font = `${weight} 164px "${face}"`;
  const size = Math.min(164, (164 * 930) / ctx.measureText(title).width);
  ctx.font = `${weight} ${size}px "${face}"`;
  ctx.fillText(title, 56, 200 + size * 0.5);
};

const Print = Mount.make(
  "Home/Print",
  { args: design },
  (poster: HTMLDivElement, initial, changes) =>
    Effect.gen(function* () {
      const canvas = poster.querySelector("canvas");
      const ctx = canvas?.getContext("2d");
      const save = poster.querySelector<HTMLButtonElement>(".poster-save");
      const status = poster.querySelector("[role=status]");
      if (!canvas || !ctx || !save || !status) {
        return Component.noop;
      }
      const download = () => {
        const link = document.createElement("a");
        link.download = "jfa-poster.png";
        link.href = canvas.toDataURL();
        link.click();
      };
      yield* Effect.acquireRelease(
        Effect.sync(() => save.addEventListener("click", download)),
        () => Effect.sync(() => save.removeEventListener("click", download)),
      );
      // An edit or theme change supersedes any pending draw, including the first one.
      yield* Stream.make(initial).pipe(
        Stream.concat(changes),
        Stream.zipLatest(editions),
        Stream.switchMap(([config, edition]) =>
          Stream.fromEffect(
            Effect.gen(function* () {
              save.disabled = true;
              const mark = markOf(config.mark);
              const image = new Image();
              image.src = mark[edition];
              const font = `${config.weight} 164px "${config.face}"`;
              const [stamp, title, label] = yield* Effect.promise(() =>
                Promise.allSettled([
                  image.decode(),
                  document.fonts.load(font, config.title),
                  document.fonts.load('400 32px "Google Sans Code"', "jfa.dev / Nº 0123456789"),
                ]),
              );
              const loaded = stamp.status === "fulfilled";
              paint(ctx, config, loaded ? image : undefined);
              status.textContent = !loaded
                ? `${mark.name} couldn't load. Choose another mark.`
                : title.status === "rejected" || label.status === "rejected"
                  ? "Using a fallback font."
                  : "";
              save.disabled = !loaded;
            }),
          ),
        ),
        Stream.runDrain,
      );
      return Component.noop;
    }),
);

const Edit = UiSchema.TaggedEnum({
  Title: { title: Schema.String },
  Face: { face: Schema.String },
  Weight: { weight: Schema.Int },
  Waves: { waves: Schema.Int },
  Ink: { palette: Schema.Int },
  Mark: { mark: Schema.String },
  Toggle: { panel: Panel },
  Reset: {},
  Remix: { offset: Schema.Int, faceOffset: Schema.Int },
});

/** The Branding poster: the old print generator, with the chosen Atlas mark as its sun. */
export const Atlas = Html.component({
  name: "HomeAtlas",
  props: Schema.Struct({}),
  model: Schema.Struct({ ...design, panel: Schema.NullOr(Panel) }),
  message: Edit,
}).make({
  init: () => ({ ...original, panel: null }),
  update: {
    Toggle: ($, { panel }) => $.evolve({ panel: $.model.panel === panel ? null : panel }),
    Reset: ($) => $.evolve(original),
    Title: ($, { title }) => $.evolve({ title }),
    Face: ($, { face }) => $.evolve({ face, weight: face === "IBM Plex Sans" ? 580 : 400 }),
    Ink: ($, { palette }) => $.evolve({ palette }),
    Weight: ($, { weight }) => $.evolve({ weight }),
    Waves: ($, { waves }) => $.evolve({ waves }),
    Mark: ($, { mark }) => $.evolve({ mark }),
    Remix: ($, { offset, faceOffset }) => {
      const next = atlasMarks.findIndex(({ id }) => id === $.model.mark) + offset;
      const face =
        faces[(faces.indexOf($.model.face) + faceOffset) % faces.length] ?? original.face;
      const nextWeight = Math.max(400, (Math.floor($.model.weight / 100) + 1) * 100);
      return $.evolve({
        palette: ($.model.palette + 1) % inks.length,
        waves: 4 + (($.model.waves + 8) % 33),
        face,
        weight:
          face === "IBM Plex Sans"
            ? 100 + (($.model.weight + 113) % 600)
            : nextWeight > (face === "Google Sans Code" ? 800 : 700)
              ? 400
              : nextWeight,
        mark: atlasMarks[next % atlasMarks.length]?.id ?? atlasSymbol.id,
      });
    },
  },
  view: (h, m) => {
    const selected = markOf(m.mark);
    const title = m.title.trim() || selected.title;
    const quick = featured.includes(m.mark) ? featured : [...featured.slice(0, -1), m.mark];
    const toggle = (panel: typeof Panel.Type) =>
      h.button
        .attrs({ type: "button", "aria-expanded": m.panel === panel ? "true" : "false" })
        .on("click", Edit.Toggle({ panel }));
    const download = (mode: "day" | "night") =>
      h.a
        .class(
          mode === "day"
            ? "ui-button font-normal dark:font-semibold"
            : "ui-button font-semibold dark:font-normal",
        )
        .attrs({
          href: selected[mode],
          download: `atlas-${selected.id}-${mode}.svg`,
        })
        .children(mode === "day" ? "Day SVG" : "Night SVG");
    return h.div
      .class("demo poster atlas")
      .attr("data-panel", m.panel ?? "closed")
      .onMount(Print({ ...m, title }))
      .children(
        h.canvas.attrs({
          width: "1520",
          height: "800",
          "aria-label":
            title === selected.name ? `Poster: ${title}` : `Poster: ${title} · ${selected.name}`,
        }),
        h.div.class("demo-pad").children(
          h.div.class("atlas-picker").children(
            toggle("gallery")
              .class("atlas-all")
              .attr(
                "aria-label",
                m.panel === "gallery"
                  ? "Show fewer marks"
                  : `Browse all ${atlasMarks.length} marks`,
              )
              .children(m.panel === "gallery" ? "Less" : `All ${atlasMarks.length}`),
            h.div
              .class("atlas-grid")
              .attr("role", "group")
              .attr("aria-label", "Poster mark")
              .children(
                atlasMarks.map((mark) =>
                  h.button
                    .key(mark.id)
                    .attrs({
                      type: "button",
                      "aria-label": mark.name,
                      title: mark.name,
                      "aria-pressed": mark.id === selected.id ? "true" : "false",
                      hidden: m.panel !== "gallery" && !quick.includes(mark.id) ? "" : undefined,
                    })
                    .on("click", Edit.Mark({ mark: mark.id }))
                    .children(h.span.class("atlas-mark").attr("style", mark.style)),
                ),
              ),
          ),
          h.div.class("studio-actions").children(
            h.button
              .class("ui-button")
              .attr("data-variant", "primary")
              .on("click", () =>
                Edit.Remix({
                  offset: 1 + Math.floor(Math.random() * (atlasMarks.length - 1)),
                  faceOffset: 1 + Math.floor(Math.random() * (faces.length - 1)),
                }),
              )
              .children(Icon(h, ShuffleIcon), "Remix"),
            toggle("customize").children(Icon(h, SlidersHorizontalIcon), "Customize"),
            toggle("download").children(Icon(h, Download01Icon), "Download"),
          ),
          h.span.attr("role", "status").class("empty:hidden"),
          h.div.class("studio-editor").children(
            h.div.class("demo-row ui-field").children(
              h.input
                .attrs({
                  "aria-label": "Poster title",
                  maxlength: "28",
                  placeholder: selected.title,
                })
                .value(m.title)
                .on("input", ({ value }) => Edit.Title({ title: value })),
              h.select
                .attr("aria-label", "Typeface")
                .value(m.face)
                .on("change", ({ value }) => Edit.Face({ face: value }))
                .children(
                  faces.map((face) => h.option.key(face).attr("value", face).children(face)),
                ),
            ),
            h.label.children(
              "Weight",
              h.input
                .attrs({
                  type: "range",
                  min: m.face === "IBM Plex Sans" ? "100" : "400",
                  max: m.face === "Google Sans Code" ? "800" : "700",
                  step: m.face === "IBM Plex Sans" ? "1" : "100",
                })
                .value(String(m.weight))
                .on("input", ({ value }) => Edit.Weight({ weight: Number(value) })),
              String(m.weight),
            ),
            h.label.children(
              "Waves",
              h.input
                .attrs({ type: "range", min: "4", max: "36" })
                .value(String(m.waves))
                .on("input", ({ value }) => Edit.Waves({ waves: Number(value) })),
              String(m.waves),
            ),
            h.div.class("demo-row").children(
              h.div.class("poster-inks").children(
                inks.map(({ name, paper, ink }, palette) =>
                  h.button
                    .key(name)
                    .attrs({
                      "aria-label": name,
                      "aria-pressed": m.palette === palette ? "true" : "false",
                      title: name,
                      style: `background:linear-gradient(125deg,${paper} 50%,${ink} 50%);color:${ink}`,
                    })
                    .on("click", Edit.Ink({ palette })),
                ),
              ),
              h.button.class("ui-button").on("click", Edit.Reset()).children("Reset poster"),
            ),
          ),
          h.div
            .class("studio-download")
            .children(
              h.div
                .class("demo-row")
                .children(
                  h.strong.children("Poster"),
                  h.button
                    .class("ui-button poster-save")
                    .disabled(true)
                    .attr("type", "button")
                    .children("Save PNG ↓"),
                ),
              h.div
                .class("demo-row")
                .children(h.strong.children(selected.name), download("day"), download("night")),
              h.code.children(
                "@jfalava/ui-brand/",
                h.span.class("hidden dark:inline").children("day/"),
                selected.path,
              ),
            ),
        ),
      );
  },
});
