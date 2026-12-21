import { Effect } from "effect";
import type { Scope } from "effect";
import { Component } from "effect/ui";

/** Draws one frame at `now`, and says whether another should follow. */
export type Frame = (now: number) => boolean;

/** An animation on one element: its frames, and what else it holds until the element goes. */
export type Animation = Readonly<{ frame: Frame; stop: () => void }>;

/**
 * Runs an animation for as long as its element is mounted, in a Mount's Scope. Frames stop while
 * the element is off screen, as in a hidden tab, and `wake` starts them again after a frame that
 * asked for no other. Visitors who prefer reduced motion get the first frame only.
 */
export const animate = (
  node: Element,
  start: (wake: () => void) => Animation | undefined,
): Effect.Effect<Component.Noop, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
      let request = 0;
      let isVisible = false;
      const wake = () => {
        if (request === 0 && isVisible) {
          request = requestAnimationFrame(draw);
        }
      };
      const animation = start(wake);
      function draw(now: number) {
        request = 0;
        if (animation?.frame(now) === true && !reduced.matches) {
          wake();
        }
      }
      const observer = new IntersectionObserver((entries) => {
        isVisible = entries.at(-1)?.isIntersecting === true;
        wake();
      });
      observer.observe(node);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(request);
        request = 0;
        isVisible = false;
        animation?.stop();
      };
    }),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.as(Component.noop));
