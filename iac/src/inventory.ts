/**
 * Canonical ownership map for the Alchemy-managed Cloudflare topology.
 * Keep this list synchronized with src/config.ts and the production runbook.
 */
export const infrastructureInventory = {
  site: {
    worker: "jfa-dev-router",
    domains: ["jfa.dev"],
    bindings: [
      "KEWEKE_LISTS",
      "KEWEKE_ALIASES",
      "KEWEKE_PAIRING",
      "KEWEKE_PASSKEY_SESSIONS",
      "KEWEKE_USERS",
      "KEWEKE_ACCESS_TEAM_DOMAIN",
      "KEWEKE_ACCESS_ADMIN_AUD",
      "COUNTRY_BLOCKLIST",
      "GITHUB_TOKEN",
      "LISTENBRAINZ_TOKEN",
      "PLAYLISTS_DEPLOY_HOOK",
    ],
  },
  kewekeAdminAccess: {
    application: "Keweke Admin",
    domain: "jfa.dev/keweke/admin",
    policyIds: ["6a8e2dfe-13b4-47f5-a954-94ff71425465"],
  },
  redirects: {
    worker: "jfa-redirects",
    domains: [
      "jfalava.com",
      "www.jfalava.com",
      "jfalava.eu",
      "cv.jfalava.eu",
      "www.jfalava.eu",
      "jfalava.ovh",
      "www.jfalava.ovh",
      "proyecto.jfalava.ovh",
      "downloads.jfalava.ovh",
      "jfa.ovh",
      "www.jfa.ovh",
      "links.jfa.ovh",
      "link-shortener.jfa.ovh",
      "cv.jfa.dev",
      "landing.jfa.dev",
      "www.jfa.dev",
      "links.jfa.dev",
      "link.jfa.dev",
      "hyperscalers.jfa.dev",
      "hyperscaler-services.jfa.dev",
    ],
  },
} as const;
