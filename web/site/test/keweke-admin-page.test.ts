import {
  exportPublicKey,
  generateEd25519KeyPair,
  publicKeyFingerprint,
  signPayload,
  userCreateSigningPayload,
} from "@jfa.dev/common/crypto";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ADMIN_PATH, answerAdmin } from "../src/keweke/admin.server.ts";

/** The admin page as Cloudflare Access hands it over: the owner's requests carry its signature. */

const TEAM = "team.cloudflareaccess.com";
const AUD = "admin-app";
const URL_OF_PAGE = `https://jfa.dev${ADMIN_PATH}`;

const adminEnv = {
  ...env,
  KEWEKE_LISTS: env.KEWEKE_LISTS,
  KEWEKE_ALIASES: env.KEWEKE_ALIASES,
  KEWEKE_PAIRING: env.KEWEKE_PAIRING,
  KEWEKE_PASSKEY_SESSIONS: env.KEWEKE_PASSKEY_SESSIONS,
  KEWEKE_USERS: env.KEWEKE_USERS,
  KEWEKE_ACCESS_TEAM_DOMAIN: TEAM,
  KEWEKE_ACCESS_ADMIN_AUD: AUD,
  ASSETS: {
    fetch: () =>
      Promise.resolve(
        new Response(
          `<!doctype html><html><head><script type="module" src="/a.js"></script></head><body><!--app-html--></body></html>`,
        ),
      ),
    connect: () => {
      throw new Error("unused");
    },
  },
};

const encode = (value: string | ArrayBuffer) =>
  btoa(typeof value === "string" ? value : String.fromCharCode(...new Uint8Array(value)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

let keys: CryptoKeyPair;

const assertionFor = async (aud: string) => {
  const content = [
    { alg: "ES256", kid: "key", typ: "JWT" },
    { aud: [aud], iss: `https://${TEAM}`, exp: Date.now() / 1000 + 60 },
  ]
    .map((part) => encode(JSON.stringify(part)))
    .join(".");
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keys.privateKey,
    new TextEncoder().encode(content),
  );
  return `${content}.${encode(signature)}`;
};

const createUser = async (username: string) => {
  const user = await generateEd25519KeyPair();
  const device = await generateEd25519KeyPair();
  const userPublicKey = await exportPublicKey(user.publicKey);
  const devicePublicKey = await exportPublicKey(device.publicKey);
  const identity = {
    userId: await publicKeyFingerprint(userPublicKey),
    deviceId: await publicKeyFingerprint(devicePublicKey),
    userPublicKey,
    devicePublicKey,
    username,
  };
  const payload = userCreateSigningPayload(identity);
  await env.KEWEKE_USERS.getByName(identity.userId).createUser({
    auth: { ...identity, signature: await signPayload(device.privateKey, payload) },
    payload,
  });
  return identity.userId;
};

const deletion = async (id: string, headers: Record<string, string>) =>
  answerAdmin(
    new Request(URL_OF_PAGE, {
      method: "POST",
      body: new URLSearchParams({ kind: "user", id }),
      headers,
    }),
    adminEnv,
  );

beforeEach(async () => {
  keys ??= await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  vi.spyOn(globalThis, "fetch").mockImplementation(() =>
    Promise.resolve(Response.json({ keys: [{ ...jwk, kid: "key", alg: "ES256" }] })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Keweke's admin page", () => {
  it("opens for no one but the owner", async () => {
    const get = (headers: Record<string, string>, settings: Partial<typeof adminEnv> = {}) =>
      answerAdmin(new Request(URL_OF_PAGE, { headers }), { ...adminEnv, ...settings });
    const assertion = await assertionFor(AUD);
    const another = await assertionFor("another-app");
    const refused = await Promise.all([
      get({}),
      get({ "cf-access-jwt-assertion": another }),
      get({ "cf-access-jwt-assertion": assertion }, { KEWEKE_ACCESS_ADMIN_AUD: "" }),
    ]);
    expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
    expect((await get({ "cf-access-jwt-assertion": assertion })).status).toBe(200);
  });

  it("lists the users, escaped, and deletes one from its own form alone", async () => {
    const id = await createUser("<b>Eve</b>");
    const headers = { "cf-access-jwt-assertion": await assertionFor(AUD) };
    const read = async () =>
      (await answerAdmin(new Request(URL_OF_PAGE, { headers }), adminEnv)).text();

    const html = await read();
    expect(html).toContain("&lt;b&gt;Eve&lt;/b&gt;");
    expect(html).not.toContain(`type="module"`);

    expect((await deletion(id, { ...headers, origin: "https://evil.example" })).status).toBe(403);
    expect((await deletion(id, { origin: "https://jfa.dev" })).status).toBe(403);
    expect(await read()).toContain(id);

    const deleted = await deletion(id, { ...headers, origin: "https://jfa.dev" });
    expect([deleted.status, deleted.headers.get("location")]).toEqual([303, ADMIN_PATH]);
    expect(await read()).not.toContain(id);
  });
});
