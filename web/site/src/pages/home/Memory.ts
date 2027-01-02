import { SectionTabs } from "@jfalava/ui-effect-ui/section-tabs";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const preferences = [
  {
    quote: "I always want an aisle seat.",
    answer: "I’d pick 12C. It’s on the aisle, just how you like it.",
  },
  {
    quote: "I like watching the landing.",
    answer: "I’d pick 8A. It’s a window seat ahead of the wing, so you can watch the landing.",
  },
  { quote: "I need extra legroom.", answer: "I’d pick 14D. That row has extra legroom." },
] as const;
const trips = [
  { plan: "hunt for records", question: "Which record did you bring back from" },
  { plan: "find a quiet bookshop", question: "What did you end up reading in" },
  { plan: "catch the last ferry", question: "How was the view from the water in" },
] as const;
const Chat = UiSchema.TaggedEnum({
  Switched: { roleplay: Schema.Boolean },
  Told: { preference: Schema.Int },
  Asked: {},
  Forgot: {},
  Restarted: {},
  Typed: { city: Schema.String },
  Picked: { city: Schema.String },
  Promised: { trip: Schema.Int },
  Slept: {},
  Compared: {},
  Returned: {},
  Reset: {},
});
const friday = () => ({ city: "", trip: 0, stage: "city" as const, recall: true });
const flight = () => ({ preference: 0, step: "choose" as const });
export const Clanka = Html.component({
  name: "HomeClanka",
  props: Schema.Struct({}),
  model: Schema.Struct({
    roleplay: Schema.Boolean,
    preference: Schema.Int,
    step: Schema.Literals(["choose", "saved", "recalled", "forgotten"]),
    city: Schema.String,
    trip: Schema.Int,
    stage: Schema.Literals(["city", "plans", "night", "morning", "home"]),
    recall: Schema.Boolean,
  }),
  message: Chat,
}).make({
  init: () => ({ ...friday(), ...flight(), roleplay: false }),
  update: {
    Switched: ($, { roleplay }) => $.evolve({ roleplay }),
    Told: ($, { preference }) => $.evolve({ preference, step: "saved" }),
    Asked: ($) => $.evolve({ step: "recalled" }),
    Forgot: ($) => $.evolve({ step: "forgotten" }),
    Restarted: ($) => $.evolve(flight()),
    Typed: ($, { city }) => $.evolve({ city }),
    Picked: ($, { city }) => $.evolve({ city, stage: "plans" }),
    Promised: ($, { trip }) => $.evolve({ trip, stage: "night" }),
    Slept: ($) => $.evolve({ stage: "morning" }),
    Compared: ($) => $.evolve({ recall: !$.model.recall }),
    Returned: ($) => $.evolve({ stage: "home" }),
    Reset: ($) => $.evolve(friday()),
  },
  view: (h, { roleplay, preference, step, stage, city, trip, recall }) => {
    const seat = preferences[preference] ?? preferences[0];
    const { plan, question } = trips[trip] ?? trips[0];
    const day = {
      city: "Friday",
      plans: "Friday",
      night: "Friday night",
      morning: "Saturday",
      home: "Sunday",
    }[stage];
    const bubble = (text: string, mine = false) =>
      h.p.class(mine ? "sol-me" : "sol-them").children(text);
    const tabs = SectionTabs(h, {
      label: "Clanka memory",
      current: roleplay ? "rp" : "assistant",
      buttons: [
        { id: "assistant", label: "Assistants", onSelect: Chat.Switched({ roleplay: false }) },
        { id: "rp", label: "Role-playing", onSelect: Chat.Switched({ roleplay: true }) },
      ],
    });
    const demo = h.div.class("clanka");
    if (!roleplay) {
      const first = step === "choose" || step === "saved";
      return demo.children(
        tabs,
        h.p.children("Tell Claude a preference. See how Hermes uses it in a new chat."),
        h.div.class("demo flight").children(
          h.div
            .class("demo-head")
            .children(
              h.span.class("flight-route").children("BIO → LIS"),
              first ? "Claude" : "Hermes",
              step !== "choose" && h.button.on("click", Chat.Restarted()).children("Start over"),
            ),
          h.div
            .class("demo-pad")
            .attr("aria-live", "polite")
            .children(
              step === "choose" && [
                bubble("What should I remember when you fly?"),
                ...preferences.map(({ quote }, index) =>
                  h.button
                    .key(quote)
                    .on("click", Chat.Told({ preference: index }))
                    .children(quote),
                ),
              ],
              !first && [
                bubble("Which seat should I pick for Lisbon?", true),
                bubble(step === "recalled" ? seat.answer : "Do you have a seat preference?"),
              ],
              (step === "saved" || step === "recalled") &&
                h.div
                  .class("flight-memory")
                  .children(
                    h.b.children(
                      step === "saved"
                        ? "Saved to Clanka via Claude"
                        : "Recalled from Claude · Your words",
                    ),
                    h.p.children(`“${seat.quote}”`),
                  ),
              step === "saved" &&
                h.button
                  .class("action")
                  .on("click", Chat.Asked())
                  .children("Ask Hermes in a new chat →"),
              step === "recalled" &&
                h.button
                  .on("click", Chat.Forgot())
                  .children("Forget this preference and ask again"),
              step === "forgotten" &&
                h.button
                  .class("action")
                  .on("click", Chat.Restarted())
                  .children("Try another preference"),
            ),
        ),
      );
    }
    return demo.children(
      tabs,
      h.p.children(
        "Plan a weekend with Sol. See which promise they remember after a night’s sleep.",
      ),
      h.div
        .class("demo sol")
        .attr("data-stage", stage)
        .children(
          h.div
            .class("demo-head")
            .children(
              h.span.class("sol-face").attr("aria-hidden", "true"),
              `Sol · ${day}`,
              h.button.on("click", Chat.Reset()).children("Start over"),
            ),
          h.div
            .class("demo-pad")
            .attr("aria-live", "polite")
            .children(
              stage === "city" && [
                bubble("Saturday’s free. Where should we go?"),
                h.div.class("demo-row").children(
                  ["Lisbon", "Kyoto", "Bilbao"].map((place) =>
                    h.button
                      .key(place)
                      .on("click", Chat.Picked({ city: place }))
                      .children(place),
                  ),
                ),
                h.div.class("demo-row").children(
                  h.input
                    .attrs({
                      placeholder: "Or type a city",
                      "aria-label": "Destination",
                      maxlength: "32",
                    })
                    .value(city)
                    .on("input", ({ value }) => Chat.Typed({ city: value })),
                  h.button
                    .disabled(!city.trim())
                    .on("click", Chat.Picked({ city: city.trim() }))
                    .children("Choose"),
                ),
              ],
              stage === "plans" && [
                bubble(`${city}!`, true),
                bubble("What should I remind you to do when we get there?"),
                ...trips.map((item, index) =>
                  h.button
                    .key(item.plan)
                    .on("click", Chat.Promised({ trip: index }))
                    .children(`Let’s ${item.plan}.`),
                ),
              ],
              stage === "night" && [
                bubble("Deal. I’ll remind you tomorrow."),
                h.div
                  .class("sol-letter")
                  .children(
                    h.b.children("Sol’s memory · Friday"),
                    h.p.children(
                      `We’re off to ${city} tomorrow. I promised I’d remind them to ${plan}.`,
                    ),
                  ),
                h.button
                  .class("action")
                  .on("click", Chat.Slept())
                  .children("Sleep & start a new chat →"),
              ],
              stage === "morning" && [
                bubble("Morning! What’s the plan?", true),
                bubble(
                  recall
                    ? `Off to ${city}! You asked me to remind you to ${plan}.`
                    : "Morning! Did we have something planned?",
                ),
                h.div
                  .class("demo-row")
                  .children(
                    h.button
                      .on("click", Chat.Compared())
                      .children(recall ? "Compare without recall" : "Bring memories back"),
                    recall &&
                      h.button.class("action").on("click", Chat.Returned()).children("We did it!"),
                  ),
              ],
              stage === "home" && [
                bubble("We did it!", true),
                bubble(`${question} ${city}?`),
                h.div
                  .class("sol-letter")
                  .children(h.b.children("Promise kept"), h.p.children(plan)),
                h.button.on("click", Chat.Reset()).children("Plan another weekend"),
              ],
            ),
        ),
    );
  },
});

const files = [
  {
    path: "pages/Home.ts",
    decision: "Exclude featured projects from Open source so each repository appears once.",
    example: "Show the demo before its links.",
  },
  {
    path: "styles.css",
    decision: "Reserve each letter’s width so the name stays still as its weight changes.",
    example: "Respect reduced motion.",
  },
  {
    path: "repositories.server.ts",
    decision: "Keep push order in the API. Home sorts by stars and uses push order for ties.",
    example: "Keep repositories with zero stars.",
  },
];
const Note = Schema.Struct({ path: Schema.String, session: Schema.Int, text: Schema.String });
const Log = UiSchema.TaggedEnum({
  Opened: { path: Schema.String },
  Typed: { draft: Schema.String },
  Saved: {},
  Started: {},
  Reset: {},
});
const fresh = () => ({ path: "pages/Home.ts", draft: "", session: 1, notes: [] });
export const Memory = Html.component({
  name: "HomeMemory",
  props: Schema.Struct({}),
  model: Schema.Struct({
    path: Schema.String,
    draft: Schema.String,
    session: Schema.Int,
    notes: Schema.Array(Note),
  }),
  message: Log,
}).make({
  init: fresh,
  update: {
    Opened: ($, { path }) => $.evolve({ path, draft: "" }),
    Typed: ($, { draft }) => $.evolve({ draft }),
    Saved: ($) => {
      const { notes, path, draft, session } = $.model;
      return $.evolve({ notes: [...notes, { path, session, text: draft.trim() }], draft: "" });
    },
    Started: ($) => $.evolve({ session: $.model.session + 1, draft: "" }),
    Reset: ($) => $.set(fresh()),
  },
  view: (h, { path, draft, session, notes }) => {
    const file = files.find((f) => f.path === path);
    return h.div.class("demo terminal").children(
      h.div
        .class("demo-head")
        .children(
          h.span.class("terminal-lights").attr("aria-hidden", "true"),
          `jfa.dev / session ${session}`,
          h.button.on("click", Log.Reset()).children("Reset"),
        ),
      h.div.class("demo-pad").children(
        h.div.class("demo-row").children(
          files.map((f) =>
            h.button
              .key(f.path)
              .attr("aria-pressed", f.path === path ? "true" : "false")
              .on("click", Log.Opened({ path: f.path }))
              .children(f.path.replace("pages/", "")),
          ),
        ),
        h.code.children(`$ machine-memory suggest --files "web/site/src/${path}" --remote`),
        h.div
          .class("terminal-results")
          .attr("aria-live", "polite")
          .children(
            h.b.children("Project decision"),
            h.p.children(file?.decision),
            notes
              .filter((note) => note.path === path)
              .map((note) =>
                h.div.children(
                  h.b.children(
                    `${note.session === session ? "Saved in" : "Recalled from"} session ${note.session}`,
                  ),
                  h.p.children(note.text),
                ),
              ),
          ),
        h.label.children(
          "Leave a note for this file",
          h.textarea
            .attrs({ rows: "2", maxlength: "140", placeholder: file?.example })
            .value(draft)
            .on("input", ({ value }) => Log.Typed({ draft: value })),
        ),
        h.div
          .class("demo-row")
          .children(
            h.button
              .class("action")
              .disabled(!draft.trim())
              .on("click", Log.Saved())
              .children("Save note"),
            h.button.on("click", Log.Started()).children("New session →"),
          ),
      ),
    );
  },
});
