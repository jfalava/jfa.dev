import {
  exportPublicKey,
  generateEd25519KeyPair,
  listMutationSigningPayload,
  listPublishSigningPayload,
  publicKeyFingerprint,
  signPayload,
  userListsSigningPayload,
  userRenameSigningPayload,
} from "@jfa.dev/common/crypto";
import { createStarterListSnapshot } from "@jfa.dev/common/lists";
import type { ListMutation, ListSnapshot } from "@jfa.dev/common/lists";
import { env, exports } from "cloudflare:workers";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import * as Api from "../src/keweke/api.ts";
import { readSharedList } from "../src/keweke/server/remote-list.ts";

/** Keweke's API over HTTP, with real signatures, as the browser calls it. */

const post = (name: string, body: BodyInit, headers: Record<string, string>) =>
  exports.default.fetch(
    new Request(`https://jfa.dev${Api.API_PATH}${name}`, { method: "POST", body, headers }),
  );

const call = async <Input, Output>(contract: Api.Contract<Input, Output>, input: Input) => {
  const response = await post(contract.name, JSON.stringify(input), {
    "content-type": "application/json",
  });
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(contract.output)(await response.json());
};

const createUser = async (username: string) => {
  const user = await generateEd25519KeyPair();
  const device = await generateEd25519KeyPair();
  const userPublicKey = await exportPublicKey(user.publicKey);
  const devicePublicKey = await exportPublicKey(device.publicKey);
  const signer = {
    userId: await publicKeyFingerprint(userPublicKey),
    deviceId: await publicKeyFingerprint(devicePublicKey),
  };
  const sign = (payload: string) => signPayload(device.privateKey, payload);
  return {
    ...signer,
    signer,
    publish: async (snapshot: ListSnapshot) =>
      call(Api.PublishList, {
        snapshot,
        publishId: `publish:${snapshot.id}`,
        auth: {
          ...signer,
          userPublicKey,
          devicePublicKey,
          username,
          signature: await sign(
            listPublishSigningPayload({
              listId: snapshot.id,
              migrationId: `publish:${snapshot.id}`,
              snapshot,
              ...signer,
              username,
            }),
          ),
        },
      }),
    check: async ({ id, revision }: ListSnapshot, itemId: string) => {
      const unsigned: ListMutation = {
        id: crypto.randomUUID(),
        baseRevision: revision,
        actor: { id: signer.userId, username },
        auth: { ...signer, signature: "unsigned-signature-placeholder" },
        command: { type: "set-item-checked", itemId, checked: true },
      };
      return call(Api.ChangeList, {
        listId: id,
        mutation: {
          ...unsigned,
          auth: { ...signer, signature: await sign(listMutationSigningPayload(unsigned)) },
        },
      });
    },
    rename: async (next: string) =>
      call(Api.RenameUser, {
        username: next,
        auth: {
          ...signer,
          signature: await sign(userRenameSigningPayload({ ...signer, username: next })),
        },
      }),
    lists: async () =>
      call(Api.ReadUserLists, {
        auth: { ...signer, signature: await sign(userListsSigningPayload(signer)) },
      }),
  };
};

const listWith = (id: string, alias: string): ListSnapshot => ({
  ...createStarterListSnapshot(id, { now: "2026-12-01T10:00:00.000Z" }),
  alias,
});

describe("Keweke's API", () => {
  it("publishes a list, takes changes from another user and shows today's names", async () => {
    const owner = await createUser("Ana");
    const friend = await createUser("Pau");
    const list = listWith("019c5f7e-7b7b-7000-8000-000000000060", "weekend-abcde");

    expect((await owner.publish(list)).status).toBe("imported");
    // The browser may repeat a request whose answer it never got.
    expect((await owner.publish(list)).status).toBe("already-imported");
    expect(
      (await friend.publish(listWith("019c5f7e-7b7b-7000-8000-000000000061", "pau-abcde"))).status,
    ).toBe("imported");

    const read = await call(Api.ReadList, { address: "weekend-abcde" });
    expect(read?.id).toBe(list.id);
    const changed = await friend.check(list, "starter-bread");
    expect(changed.status).toBe("ok");
    const stale = await owner.check(list, "starter-tomatoes");
    expect(stale.status).toBe("conflict");

    await friend.rename("Pau V.");
    const renamed = await call(Api.ReadList, { address: list.id });
    expect(renamed?.items.find(({ id }) => id === "starter-bread")?.updatedBy?.username).toBe(
      "Pau V.",
    );

    const lists = await friend.lists();
    expect(lists.status === "ok" && [lists.snapshots.length, lists.owned]).toEqual([
      2,
      ["019c5f7e-7b7b-7000-8000-000000000061"],
    ]);
  });

  it("keeps an alias with the list that has it", async () => {
    const first = await createUser("First");
    const second = await createUser("Second");
    const list = listWith("019c5f7e-7b7b-7000-8000-000000000062", "taken-abcde");
    await first.publish(list);
    expect(
      await second.publish(listWith("019c5f7e-7b7b-7000-8000-000000000063", "taken-abcde")),
    ).toEqual({ status: "alias-conflict" });
    expect((await call(Api.ReadList, { address: "taken-abcde" }))?.id).toBe(list.id);
  });

  it("describes a published list, by its id or alias, in the reader's language", async () => {
    const owner = await createUser("Ana");
    const list = listWith("019c5f7e-7b7b-7000-8000-000000000064", "shared-abcde");
    await owner.publish(list);
    // The starter list has three items, one of them ticked.
    expect(await readSharedList(env, "SHARED-abcde", "en-US")).toEqual({
      address: "SHARED-abcde",
      title: list.title,
      description: "3 items · 1 done",
    });
    expect((await readSharedList(env, list.id, "es-ES"))?.description).toBe(
      "3 artículos · 1 hecho",
    );
    const missing = ["019c5f7e-7b7b-7000-8000-0000000000ff", "nobody-abcde", "user agent"];
    expect(
      await Promise.all(missing.map((address) => readSharedList(env, address, "en-US"))),
    ).toEqual([null, null, null]);
  });

  it("refuses a form post, an unreadable body and an unknown call", async () => {
    const json = { "content-type": "application/json" };
    const statuses = await Promise.all([
      post("read-list", '{"address":"a"}', { "content-type": "text/plain" }),
      post("read-list", "{", json),
      post("read-list", '{"address":1}', json),
      post("nothing", "{}", json),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual([415, 400, 400, 404]);
    expect(await call(Api.ReadList, { address: "not-an-id" })).toBeNull();
  });
});
