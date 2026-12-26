import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const hosts = [
  { name: "MacBook", manager: "Homebrew" },
  { name: "Linux box", manager: "Nix" },
  { name: "Windows", manager: "WinGet" },
];
const tools = ["Git", "Neovim", "ripgrep", "Starship"];
const Setup = UiSchema.TaggedEnum({
  Selected: { host: Schema.String },
  Toggled: { tool: Schema.String },
  Preset: {},
  Drift: {},
  Applied: {},
  Reset: {},
});
const initial = () => ({
  host: "MacBook",
  desired: ["Git", "Starship"],
  installed: { MacBook: ["Git"], "Linux box": ["Neovim"], Windows: [] },
  report: "",
});
const FleetState = Schema.Struct({
  host: Schema.String,
  desired: Schema.Array(Schema.String),
  installed: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  report: Schema.String,
});
const missing = (m: typeof FleetState.Type, host: string) =>
  m.desired.filter((t) => !m.installed[host]?.includes(t));
const editors = ["Neovim", "ripgrep"];
const hasEditors = (toolsChosen: ReadonlyArray<string>) =>
  editors.every((t) => toolsChosen.includes(t));
export const Fleet = Html.component({
  name: "HomeFleet",
  props: Schema.Struct({}),
  model: FleetState,
  message: Setup,
}).make({
  init: initial,
  update: {
    Selected: ($, { host }) => $.evolve({ host, report: "" }),
    Toggled: ($, { tool }) => {
      const { desired } = $.model;
      return $.evolve({
        desired: desired.includes(tool) ? desired.filter((t) => t !== tool) : [...desired, tool],
        report: "",
      });
    },
    Preset: ($) => {
      const { desired } = $.model;
      const others = desired.filter((t) => !editors.includes(t));
      return $.evolve({
        desired: hasEditors(desired) ? others : [...others, ...editors],
        report: "",
      });
    },
    Drift: ($) => {
      const { host, installed, desired } = $.model;
      const current = installed[host] ?? [];
      const lost = current.find((t) => desired.includes(t));
      return $.evolve({
        installed: { ...installed, [host]: current.filter((t) => t !== lost) },
        report: `${lost} was removed outside the manager.`,
      });
    },
    Applied: ($) => {
      const { host, installed } = $.model;
      const add = missing($.model, host);
      return $.evolve({
        installed: { ...installed, [host]: [...(installed[host] ?? []), ...add] },
        report: `Installed ${add.join(", ")}.`,
      });
    },
    Reset: ($) => $.set(initial()),
  },
  view: (h, m) => {
    const { host, desired, installed, report } = m;
    const pending = missing(m, host);
    return h.div.class("demo fleet").children(
      h.div
        .class("demo-head")
        .children("Sample fleet", h.button.on("click", Setup.Reset()).children("Reset fleet")),
      h.div.class("demo-pad").children(
        h.div.class("machines").children(
          hosts.map(({ name }) => {
            const count = missing(m, name).length;
            return h.button
              .key(name)
              .attr("aria-pressed", name === host ? "true" : "false")
              .on("click", Setup.Selected({ host: name }))
              .children(
                h.span.class("device").attr("aria-hidden", "true"),
                name,
                h.span.children(count ? `${count} missing` : "In sync"),
              );
          }),
        ),
        h.div
          .class("demo-row")
          .children(
            "Shared setup",
            h.button
              .on("click", Setup.Preset())
              .children(hasEditors(desired) ? "Deselect editor tools" : "Add editor tools"),
          ),
        h.div
          .class("packages")
          .children(
            tools.map((tool) =>
              h.label
                .key(tool)
                .children(
                  h.input
                    .attr("type", "checkbox")
                    .checked(desired.includes(tool))
                    .on("change", Setup.Toggled({ tool })),
                  tool,
                  h.span.children(
                    installed[host]?.includes(tool)
                      ? "Installed"
                      : desired.includes(tool)
                        ? "To install"
                        : "Skipped",
                  ),
                ),
            ),
          ),
        h.div
          .class("fleet-report")
          .attr("role", "status")
          .children(
            report && h.p.children(report),
            hosts.find((item) => item.name === host)?.manager,
            " / ",
            pending.length ? pending.join(" + ") : "Nothing to install",
          ),
        h.div.class("demo-row").children(
          h.button
            .disabled(!installed[host]?.some((t) => desired.includes(t)))
            .on("click", Setup.Drift())
            .children("Simulate drift"),
          h.button
            .class("action")
            .disabled(!pending.length)
            .on("click", Setup.Applied())
            .children(`Apply to ${host}`),
        ),
        h.p.children("Unchecking a tool leaves existing installs alone."),
      ),
    );
  },
});
