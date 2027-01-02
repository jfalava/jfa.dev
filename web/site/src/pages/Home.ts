import ArrowUpRight01Icon from "@hugeicons/core-free-icons/ArrowUpRight01Icon";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import { Effect, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { RepositoryLink } from "../data.ts";
import { SiteFooter } from "../Footer.ts";

import { Atlas } from "./home/Atlas.ts";
import { Fleet } from "./home/Fleet.ts";
import { Manifold } from "./home/Manifold.ts";
import { Clanka, Memory } from "./home/Memory.ts";

const projects = [
  {
    name: "Branding",
    url: "https://ui.jfa.dev/",
    repository: "ui",
    demo: Atlas,
  },
  {
    name: "Clanka",
    url: "https://clanka.jfa.dev/",
    repository: "clanka",
    demo: Clanka,
  },
  {
    name: "Machine Memory",
    url: "https://machine-memory.jfa.dev/",
    repository: "machine-memory",
    demo: Memory,
  },
  {
    name: "Manifold",
    url: "https://manifold.jfa.dev/",
    repository: "manifold",
    demo: Manifold,
  },
  {
    name: "Outfitting Manager",
    url: "https://outfitting.jfa.dev/",
    repository: "outfitting-manager",
    demo: Fleet,
  },
];

const bio =
  "I write code, overengineer solutions to problems nobody else has, and have an objectively better taste in music than you.";

const profiles = {
  GitHub: "https://github.com/jfalava",
  Bluesky: "https://bsky.app/profile/jfalava.com",
  X: "https://x.com/jorgefalava",
  Tangled: "https://tangled.org/jfa.dev",
};

// Closing a taller demo above the clicked row can pull its heading out of the pane.
const ProjectRows = Mount.make("Home/ProjectRows", {}, (section: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const reveal = ({ target }: Event) => {
        if (target instanceof HTMLDetailsElement && target.open) {
          target.querySelector("summary")?.scrollIntoView({ block: "nearest" });
        }
      };
      section.addEventListener("toggle", reveal, true);
      return () => section.removeEventListener("toggle", reveal, true);
    }),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.as(Component.noop)),
);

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

export const Home = <Message>(
  h: Html.H<Message>,
  result: AsyncResult.AsyncResult<ReadonlyArray<RepositoryLink>, unknown>,
  tab: string,
) => {
  const external = { rel: "noopener noreferrer", target: "_blank" };
  const repositories = Option.getOrElse(AsyncResult.value(result), () => []);
  // Stable sort keeps GitHub's most recently pushed first for ties.
  const openSource = repositories
    .filter((repo) => !projects.some((project) => project.repository === repo.name))
    .sort((a, b) => b.stars - a.stars);
  const entry = ({ name, url, description, stars }: RepositoryLink) =>
    h.a
      .key(url)
      .class("home-entry")
      .attrs({ href: url, ...external })
      .children(
        h.span
          .class("flex items-center justify-between gap-3")
          .children(
            name,
            stars > 0 &&
              h.span
                .class("flex items-center gap-1 text-sm text-muted-foreground tabular-nums")
                .children(
                  Icon(h, StarIcon),
                  String(stars),
                  h.span.class("sr-only").children(stars === 1 ? " star" : " stars"),
                ),
          ),
        description &&
          h.span
            .class("font-serif text-[1.0625rem] leading-[1.3] text-muted-foreground")
            .children(description),
      );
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
        h.div
          .class("home-intro")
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
                  h.a
                    .attrs({ href, rel: "me noopener noreferrer", target: "_blank" })
                    .children(label),
                ),
              ),
          ),
        h.section
          .class("home-projects")
          .attr("aria-label", "Projects")
          .onMount(ProjectRows())
          .children(
            h.h2.children("Projects"),
            ...projects.map(({ name, url, repository, demo }) => {
              const description = repositories.find(
                (repo) => repo.name === repository,
              )?.description;
              return h.details
                .key(repository)
                .attrs({ name: `projects-${tab}`, open: repository === "ui" ? "" : undefined })
                .children(
                  h.summary.children(
                    h.strong.children(name),
                    description && h.span.children(description),
                  ),
                  demo(h, { key: repository, props: {} }),
                  h.div
                    .class("project-links")
                    .children(
                      h.a
                        .attrs({ href: url, ...external })
                        .children("Visit site", Icon(h, ArrowUpRight01Icon)),
                      h.a
                        .attrs({ href: `https://github.com/jfalava/${repository}`, ...external })
                        .children("GitHub", Icon(h, ArrowUpRight01Icon)),
                    ),
                );
            }),
            h.p
              .class("project-note")
              .children("Local demos with sample data. Reload to start over."),
          ),
        h.section
          .class("home-source")
          .attr("aria-label", "Open source")
          .children(
            h.h2.children("Open source"),
            ...openSource.map(entry),
            openSource.length === 0 &&
              h.p
                .class("text-sm text-muted-foreground")
                .attr("role", "status")
                .children(
                  AsyncResult.isInitial(result)
                    ? "Loading repositories…"
                    : "No repositories to show.",
                ),
          ),
      ),
    SiteFooter(h),
  );
};
