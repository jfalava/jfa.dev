import { Mount } from "effect/ui";

import { animate } from "./animate.ts";

/** The name set in Pretendard's variable weights: each letter is bolder the nearer the pointer. */

const LIGHTEST = 100;
const HEAVIEST = 900;

/** A letter's weight at `distance`, as a share of half the name's width. */
const weightAt = (distance: number) =>
  Math.round(Math.max(LIGHTEST, HEAVIEST * (1 - distance) + LIGHTEST));

const settings = (weight: number) => `"wght" ${weight}`;

/** The letter's weight with the pointer at the middle, which the server renders. */
export const restingWeight = (index: number, count: number) =>
  settings(weightAt(Math.abs((2 * index + 1) / count - 1)));

/** Follows the pointer across the element's `[data-letter]`s. */
export const TextPressure = Mount.make("TextPressure", {}, (title: HTMLElement) =>
  animate(title, (wake) => {
    const letters = [...title.querySelectorAll<HTMLElement>("[data-letter]")];
    const middle = title.getBoundingClientRect();
    const target = { x: middle.x + middle.width / 2, y: middle.y + middle.height / 2 };
    const at = { ...target };
    const follow = (event: PointerEvent) => {
      target.x = event.clientX;
      target.y = event.clientY;
      wake();
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return {
      frame: () => {
        at.x += (target.x - at.x) / 15;
        at.y += (target.y - at.y) / 15;
        // Every letter is measured before any changes, so a frame lays the name out once.
        const reach = title.getBoundingClientRect().width / 2;
        const weights = letters.map((letter) => {
          const box = letter.getBoundingClientRect();
          const x = box.x + box.width / 2 - at.x;
          const y = box.y + box.height / 2 - at.y;
          return settings(weightAt(Math.hypot(x, y) / reach));
        });
        for (const [index, letter] of letters.entries()) {
          letter.style.fontVariationSettings = weights[index] ?? "";
        }
        return Math.hypot(target.x - at.x, target.y - at.y) > 0.5;
      },
      stop: () => window.removeEventListener("pointermove", follow),
    };
  }),
);
