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

const Pressure = Mount.make("NamePressure", {}, (home: HTMLDivElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const letters = Array.from(home.querySelectorAll<HTMLSpanElement>("[data-letter]"));
      const reset = () => {
        for (const letter of letters) {
          letter.style.removeProperty("--weight");
        }
      };
      const move = ({ clientX, clientY }: PointerEvent | Touch) => {
        const weights = letters.map((letter) => {
          const { x, y, width, height } = letter.getBoundingClientRect();
          const distance = Math.hypot(clientX - x - width / 2, clientY - y - height / 2);
          // Plex tops out at 700. Keep the nearest letters at full weight before tapering off.
          const falloff = Math.max(0, distance / height - 0.65) / 1.6;
          return Math.round(700 - 350 * Math.min(1, falloff));
        });
        if (weights.every((weight) => weight === 350)) {
          return reset();
        }
        for (const [index, letter] of letters.entries()) {
          letter.style.setProperty("--weight", String(weights[index]));
        }
      };
      // A browser can cancel pointer events once it takes over a swipe for scrolling.
      const touch = (event: TouchEvent) => {
        const finger = event.touches[0];
        if (finger === undefined || event.touches.length > 1) {
          reset();
        } else {
          move(finger);
        }
      };
      const controller = new AbortController();
      const options = { passive: true, signal: controller.signal };
      const name = home.querySelector<HTMLSpanElement>(".home-name");
      name?.addEventListener(
        "pointermove",
        (event) => {
          if (event.pointerType !== "touch") {
            move(event);
          }
        },
        options,
      );
      name?.addEventListener(
        "pointerleave",
        (event) => {
          if (event.pointerType !== "touch") {
            reset();
          }
        },
        options,
      );
      home.addEventListener("touchstart", touch, options);
      home.addEventListener("touchmove", touch, options);
      home.addEventListener("touchend", reset, options);
      home.addEventListener("touchcancel", reset, options);
      return () => {
        controller.abort();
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
  return h.div.class("h-full overflow-auto").children(
    h.div
      .class("home")
      .onMount(Pressure())
      .children(
        h.h1.children(
          h.span.class("sr-only").children("Hey, I’m Jorge Fernando."),
          h.span
            .attr("aria-hidden", "true")
            .children(
              "Hey, I’m ",
              h.span.class("home-name").children(word("Jorge"), " ", word("Fernando")),
              ".",
            ),
        ),
        h.p.children(bio),
        h.nav
          .attr("aria-label", "Profiles")
          .children(
            ...Object.entries(profiles).map(([label, href]) =>
              h.a.attrs({ href, rel: "me noopener noreferrer", target: "_blank" }).children(label),
            ),
          ),
      ),
  );
};
