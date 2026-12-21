import GithubIcon from "@hugeicons/core-free-icons/GithubIcon";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetRepositories } from "../data.ts";

import { Grainient } from "./home/grainient.ts";
import { TextPressure, restingWeight } from "./home/text-pressure.ts";

/** The landing page, which is also what a new tab shows. */

const NAME = "Jorge Fernando Álava";
const words = NAME.split(" ");
const letterCount = words.join("").length;

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({}),
  queries: { repositories: { query: GetRepositories, args: () => ({}) } },
}).make({
  init: () => ({}),
  update: {},
  view: (h) => {
    const { repositories } = h.queries;
    const found = AsyncResult.isSuccess(repositories) ? repositories.value : [];
    return h.div.class("hero").children(
      h.canvas.class("hero-ground").attr("aria-hidden", "true").onMount(Grainient()),
      h.h1.class("sr-only").children(NAME),
      h.div
        .class("hero-name")
        .attr("aria-hidden", "true")
        .onMount(TextPressure())
        .children(
          words.flatMap((word, index) => {
            const before = words.slice(0, index).join("").length;
            const letters = h.span.key(word).children(
              Array.from(word, (letter, place) =>
                h.span
                  .key(String(place))
                  .attr("data-letter", "")
                  .style({ fontVariationSettings: restingWeight(before + place, letterCount) })
                  .children(letter),
              ),
            );
            return index === 0 ? [letters] : [" ", letters];
          }),
        ),
      h.section
        .class("hero-shelf")
        .attr("aria-label", "Working on")
        .children(
          h.h2.children("Working on"),
          h.ul.children(
            found.map((repository) =>
              h.li.key(repository.url).children(
                h.a
                  .class("ui-button")
                  .attrs({
                    href: repository.url,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    "data-size": "sm",
                    "aria-label": `Open ${repository.name} on GitHub`,
                  })
                  .children(Icon(h, GithubIcon, "ui-icon-xs"), repository.name),
              ),
            ),
          ),
        ),
    );
  },
});
