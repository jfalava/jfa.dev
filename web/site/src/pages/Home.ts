import { Effect } from "effect";
import { Component, Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

const bio =
  "I write code, overengineer solutions to problems nobody else has, and have an objectively better taste in music than you.";

const profiles = {
  GitHub: "https://github.com/jfalava",
  Bluesky: "https://bsky.app/profile/jfalava.com",
  X: "https://x.com/jorgefalava",
  Tangled: "https://tangled.org/jfa.dev",
};

const Pressure = Mount.make("NamePressure", {}, (name: HTMLSpanElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const letters = Array.from(name.querySelectorAll<HTMLSpanElement>("[data-letter]"));
      const move = (event: PointerEvent) => {
        if (event.pointerType === "touch") {
          return;
        }
        const weights = letters.map((letter) => {
          const { x, y, width, height } = letter.getBoundingClientRect();
          const distance = Math.hypot(
            event.clientX - x - width / 2,
            event.clientY - y - height / 2,
          );
          return Math.round(350 + 350 * Math.max(0, 1 - distance / (2 * height)));
        });
        for (const [index, letter] of letters.entries()) {
          letter.style.setProperty("--weight", String(weights[index]));
        }
      };
      const reset = () => {
        for (const letter of letters) {
          letter.style.removeProperty("--weight");
        }
      };
      name.addEventListener("pointermove", move);
      name.addEventListener("pointerleave", reset);
      return () => {
        name.removeEventListener("pointermove", move);
        name.removeEventListener("pointerleave", reset);
      };
    }),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.as(Component.noop)),
);

export const Home = <Message>(h: Html.H<Message>) => {
  const word = (text: string) =>
    h.span
      .class("whitespace-nowrap")
      .children(
        ...Array.from(text, (letter) =>
          h.span.attr("data-letter", letter).children(h.span.children(letter)),
        ),
      );
  return h.div
    .class("h-full overflow-auto")
    .children(
      h.div
        .class("home")
        .children(
          h.h1.children(
            h.span.class("sr-only").children("Hey, I’m Jorge Fernando."),
            h.span
              .attr("aria-hidden", "true")
              .children(
                "Hey, I’m ",
                h.span
                  .class("home-name")
                  .onMount(Pressure())
                  .children(word("Jorge"), " ", word("Fernando")),
                ".",
              ),
          ),
          h.p.children(bio),
          h.nav
            .attr("aria-label", "Profiles")
            .children(
              ...Object.entries(profiles).map(([label, href]) =>
                h.a
                  .attrs({ href, rel: "me noopener noreferrer", target: "_blank" })
                  .children(label),
              ),
            ),
        ),
    );
};
