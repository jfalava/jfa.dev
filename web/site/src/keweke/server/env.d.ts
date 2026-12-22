import type { KewekeAliasDirectory } from "./aliases.ts";
import type { KewekeList } from "./list.ts";
import type { KewekePairingSession } from "./pairing.ts";
import type { KewekePasskeySession } from "./passkey-session.ts";
import type { KewekeUserDirectory } from "./users.ts";

declare global {
  namespace Cloudflare {
    interface Env {
      KEWEKE_LISTS: DurableObjectNamespace<KewekeList>;
      KEWEKE_ALIASES: DurableObjectNamespace<KewekeAliasDirectory>;
      KEWEKE_PAIRING: DurableObjectNamespace<KewekePairingSession>;
      KEWEKE_PASSKEY_SESSIONS: DurableObjectNamespace<KewekePasskeySession>;
      KEWEKE_USERS: DurableObjectNamespace<KewekeUserDirectory>;
      /** Cloudflare Access's team and application for the admin page. Unset locally. */
      KEWEKE_ACCESS_TEAM_DOMAIN?: string;
      KEWEKE_ACCESS_ADMIN_AUD?: string;
    }
  }
}
