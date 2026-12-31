import { Effect, Schema, Stream } from "effect";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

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
};
const Design = Schema.Struct(design);

const paint = (ctx: CanvasRenderingContext2D, config: typeof Design.Type) => {
  const { title, face, weight, waves, palette } = config;
  const colours = inks[palette];
  if (!colours) {
    return;
  }
  const { paper, ink, sun } = colours;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1520, 800);
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(1210, 575, 192, 0, Math.PI * 2);
  ctx.fill();
  // Occlude the previous contour with paper, as on a two-ink print.
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.min(7, 112 / waves);
  for (let row = 0; row < waves; row++) {
    const t = row / waves;
    ctx.beginPath();
    for (let x = 0; x <= 1520; x += 4) {
      ctx.lineTo(
        x,
        492 + t * 410 + Math.sin(x / 175 + t * 3.1) * 77 + Math.sin(x / 103 - t * 5) * 27,
      );
    }
    ctx.lineTo(1520, 850);
    ctx.lineTo(0, 850);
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
  const text = title.trim() || "Untitled";
  ctx.font = `${weight} 240px "${face}"`;
  const size = Math.min(240, (240 * 1380) / ctx.measureText(text).width);
  ctx.font = `${weight} ${size}px "${face}"`;
  ctx.fillText(text, 52, 180 + size * 0.5);
};

const Print = Mount.make(
  "Home/Print",
  { args: design },
  (canvas: HTMLCanvasElement, _initial, changes) =>
    Stream.runForEach(changes, (config) =>
      Effect.gen(function* () {
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          return;
        }
        const font = `${config.weight} 240px "${config.face}"`;
        yield* Effect.promise(() =>
          Promise.allSettled([
            document.fonts.load(font, config.title.trim() || "Untitled"),
            document.fonts.load('400 32px "Google Sans Code"', "jfa.dev / Nº 0123456789"),
          ]),
        );
        paint(ctx, config);
      }),
    ).pipe(Effect.as(Component.noop)),
);

const Save = Mount.make("Home/Save", {}, (link: HTMLAnchorElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const save = () => {
        const canvas = link.closest(".poster")?.querySelector("canvas");
        if (canvas) {
          link.href = canvas.toDataURL();
        }
      };
      link.addEventListener("click", save);
      return () => link.removeEventListener("click", save);
    }),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.as(Component.noop)),
);

const Edit = UiSchema.TaggedEnum({
  Title: { title: Schema.String },
  Face: { face: Schema.String },
  Weight: { weight: Schema.Int },
  Waves: { waves: Schema.Int },
  Ink: { palette: Schema.Int },
  Remix: {},
});
export const Poster = Html.component({
  name: "HomePoster",
  props: Schema.Struct({}),
  model: Design,
  message: Edit,
}).make({
  init: () => ({ title: "Night Ferry", face: "IBM Plex Sans", weight: 580, waves: 21, palette: 0 }),
  update: {
    Title: ($, { title }) => $.evolve({ title }),
    Face: ($, { face }) => $.evolve({ face, weight: face === "IBM Plex Sans" ? 580 : 400 }),
    Ink: ($, { palette }) => $.evolve({ palette }),
    Weight: ($, { weight }) => $.evolve({ weight }),
    Waves: ($, { waves }) => $.evolve({ waves }),
    Remix: ($) =>
      $.evolve({
        palette: ($.model.palette + 1) % inks.length,
        waves: 4 + (($.model.waves + 8) % 33),
        weight:
          $.model.face === "IBM Plex Sans"
            ? 100 + (($.model.weight + 113) % 600)
            : $.model.weight === ($.model.face === "Google Sans Code" ? 800 : 700)
              ? 400
              : $.model.weight + 100,
      }),
  },
  view: (h, m) =>
    h.div.class("demo poster").children(
      h.canvas
        .attrs({ width: "1520", height: "800", "aria-label": `Poster: ${m.title}` })
        .onMount(Print(m)),
      h.div.class("demo-pad").children(
        h.div.class("demo-row ui-field").children(
          h.input
            .attrs({ "aria-label": "Poster title", maxlength: "28" })
            .value(m.title)
            .on("input", ({ value }) => Edit.Title({ title: value })),
          h.select
            .attr("aria-label", "Typeface")
            .value(m.face)
            .on("change", ({ value }) => Edit.Face({ face: value }))
            .children(faces.map((face) => h.option.key(face).attr("value", face).children(face))),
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
          h.button.class("ui-button").on("click", Edit.Remix()).children("Remix"),
          h.a
            .class("ui-button")
            .attrs({ download: "jfa-poster.png", href: "#", "data-variant": "primary" })
            .onMount(Save())
            .children("Save PNG ↓"),
        ),
      ),
    ),
});
