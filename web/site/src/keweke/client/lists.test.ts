import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, test } from "bun:test";

import { applyListMutation } from "@jfa.dev/common/lists";
import type { ListCommand, ListSnapshot } from "@jfa.dev/common/lists";
import { Schema } from "effect";

import { ChangeList } from "../api.ts";

// Bun runs Dexie, a CommonJS module, before any import above, and Dexie looks for IndexedDB once.
const { ensureIdentity, updateIdentity } = await import("./identity.ts");
const { changeList, createList, nameList, openList } = await import("./lists.ts");
const { database, savePublished } = await import("./storage.ts");

const decodeChange = Schema.decodeUnknownSync(ChangeList.input);

const add = (id: string): ListCommand => ({
  type: "add-item",
  item: { id, name: id, quantity: 1, unit: "EA", amount: "", category: "GENERAL" },
});

const savedItems = async (id: string) =>
  (await database.lists.get(id))?.snapshot.items.map((item) => item.id);

const realFetch = globalThis.fetch;

beforeEach(async () => {
  await Promise.all([database.lists.clear(), database.identity.clear()]);
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** A published list, with a server that refuses a change made for another revision. */
const publishedList = async () => {
  const id = await createList();
  const saved = await database.lists.get(id);
  if (saved === undefined) {
    throw new Error("The list was not stored");
  }
  await database.lists.put({ ...saved, role: "owner" });
  await ensureIdentity();
  await updateIdentity({ username: "Ana", isRemote: true });
  const server = { snapshot: saved.snapshot, delay: 20 };
  globalThis.fetch = Object.assign(
    async (_url: string | URL | Request, init?: RequestInit) => {
      const { mutation } = decodeChange(await new Response(init?.body).json());
      const wait = server.delay;
      server.delay = 0;
      await Bun.sleep(wait);
      const next =
        mutation.baseRevision === server.snapshot.revision
          ? applyListMutation(server.snapshot, mutation)
          : null;
      server.snapshot = next ?? server.snapshot;
      return Response.json({
        status: next === null ? "conflict" : "ok",
        snapshot: server.snapshot,
      });
    },
    { preconnect: realFetch.preconnect },
  );
  return { id, server };
};

test("changes made at once all land in a local list", async () => {
  const id = await createList();
  expect(await Promise.all(["a", "b", "c"].map((item) => changeList(id, add(item))))).toEqual([
    "ok",
    "ok",
    "ok",
  ]);
  expect(await savedItems(id)).toEqual(["a", "b", "c"]);
});

test("a change to a published list waits for the one before it", async () => {
  const { id } = await publishedList();
  // The first answer is the slowest, so an unqueued second change would start from revision 0.
  expect(await Promise.all([changeList(id, add("a")), changeList(id, add("b"))])).toEqual([
    "ok",
    "ok",
  ]);
  expect(await savedItems(id)).toEqual(["a", "b"]);
});

test("a conflict stores the server's list", async () => {
  const { id, server } = await publishedList();
  const elsewhere = applyListMutation(server.snapshot, {
    id: "elsewhere",
    baseRevision: 0,
    command: add("theirs"),
  });
  server.snapshot = elsewhere ?? server.snapshot;
  expect(await changeList(id, add("mine"))).toBe("conflict");
  expect(await savedItems(id)).toEqual(["theirs"]);
});

test("a list opens by its id and by its alias", async () => {
  const id = await createList();
  const alias = await nameList(id);
  expect(alias).toBeString();
  expect(await openList(` ${id.toUpperCase()} `)).toBe(id);
  expect(await openList(alias ?? "")).toBe(id);
});

test("an older answer of the server never replaces a newer list, nor any a local one", async () => {
  const id = await createList();
  const saved = await database.lists.get(id);
  if (saved === undefined) {
    throw new Error("The list was not stored");
  }
  const at = (revision: number): ListSnapshot => ({ ...saved.snapshot, revision });
  const revision = async () => (await database.lists.get(id))?.snapshot.revision;

  await savePublished(at(5));
  expect(await revision()).toBe(0);

  await database.lists.put({ ...saved, role: "owner", snapshot: at(3) });
  await savePublished(at(2));
  expect(await revision()).toBe(3);
  await savePublished(at(4));
  expect(await revision()).toBe(4);
  expect((await database.lists.get(id))?.role).toBe("owner");
});
