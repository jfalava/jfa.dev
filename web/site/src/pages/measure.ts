import { Effect, Queue, Schema, Stream } from "effect";
import { Mount } from "effect/ui";

export const BoxSize = Schema.Struct({ width: Schema.Finite, height: Schema.Finite });

/** An element's inner size, now and as it changes. A hidden element has none to report. */
export const Measure = Mount.makeStream("site/Measure", {}, (node: HTMLElement) =>
  Stream.callback<typeof BoxSize.Type>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new ResizeObserver(() => {
          const { clientWidth: width, clientHeight: height } = node;
          if (width > 0 && height > 0) {
            Queue.offerUnsafe(queue, { width, height });
          }
        });
        observer.observe(node);
        return observer;
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    ),
  ),
);
