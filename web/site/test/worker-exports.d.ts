import type * as Worker from "./worker.ts";

declare global {
  namespace Cloudflare {
    /** Types `exports` of `cloudflare:workers`. */
    interface GlobalProps {
      mainModule: typeof Worker;
    }
  }
}
