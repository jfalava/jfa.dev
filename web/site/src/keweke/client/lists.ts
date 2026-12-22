import { createListAlias } from "@jfa.dev/common/aliases";
import {
  aliasSigningPayload,
  listDeletionSigningPayload,
  listMutationSigningPayload,
  listPublishSigningPayload,
  userListsSigningPayload,
} from "@jfa.dev/common/crypto";
import { applyListMutation, createListSnapshot } from "@jfa.dev/common/lists";
import type { ListCommand, ListMutation } from "@jfa.dev/common/lists";
import { uuidv7 } from "uuidv7";

import * as Api from "../api.ts";
import type { ChangeResult, PublishResult, SavedList } from "../model.ts";
import { isUuidV7, normalizeListAddress } from "../rules/list-id.ts";

import { authorize, ensureIdentity, updateIdentity } from "./identity.ts";
import { ask } from "./request.ts";
import { database, savePublished } from "./storage.ts";
import type { SavedIdentity } from "./storage.ts";

/** The work on lists: open, change, publish and remove them, here or on the server. */

/**
 * The id of the list at an address, which is stored here once this ends, or `null` when there
 * is none. A published list this browser has opens as it was, and its live connection
 * (live.ts) brings it up to date.
 */
export const openList = async (address: string): Promise<string | null> => {
  const wanted = normalizeListAddress(address);
  const saved = isUuidV7(wanted)
    ? await database.lists.get(wanted)
    : await database.lists.filter(({ snapshot }) => snapshot.alias === wanted).first();
  if (saved !== undefined) {
    return saved.id;
  }
  const snapshot = await ask(Api.ReadList, { address: wanted });
  if (snapshot === null) {
    return null;
  }
  await savePublished(snapshot);
  return snapshot.id;
};

export const createList = async (): Promise<string> => {
  const snapshot = createListSnapshot(uuidv7());
  await database.lists.put({ id: snapshot.id, role: "local", snapshot });
  return snapshot.id;
};

const turns = new Map<string, Promise<unknown>>();

/** Runs the work on one list in order: each change is signed for the revision before it. */
const inTurn = <A>(listId: string, run: () => Promise<A>): Promise<A> => {
  const turn = (turns.get(listId) ?? Promise.resolve()).then(run, run);
  turns.set(listId, turn);
  return turn;
};

const mutationOf = (
  { snapshot }: SavedList,
  command: ListCommand,
  { userId, username }: SavedIdentity,
): ListMutation => ({
  id: uuidv7(),
  baseRevision: snapshot.revision,
  actor: username === null ? null : { id: userId, username },
  auth: null,
  command,
});

const changeHere = (id: string, command: ListCommand, identity: SavedIdentity) =>
  database.transaction("rw", database.lists, async (): Promise<ChangeResult> => {
    const saved = await database.lists.get(id);
    if (saved === undefined) {
      return "missing";
    }
    const snapshot = applyListMutation(saved.snapshot, mutationOf(saved, command, identity));
    if (snapshot === null) {
      return "conflict";
    }
    await database.lists.put({ ...saved, snapshot });
    return "ok";
  });

const changeThere = async (
  saved: SavedList,
  command: ListCommand,
  identity: SavedIdentity,
): Promise<ChangeResult> => {
  if (!identity.isRemote) {
    return "unauthorized";
  }
  const mutation = mutationOf(saved, command, identity);
  const auth = await authorize(identity, (signer) =>
    listMutationSigningPayload({ ...mutation, auth: { ...signer, signature: "" } }),
  );
  const result = await ask(Api.ChangeList, { listId: saved.id, mutation: { ...mutation, auth } });
  if ("snapshot" in result) {
    await savePublished(result.snapshot);
  }
  return result.status;
};

const change = async (id: string, command: ListCommand): Promise<ChangeResult> => {
  const [saved, identity] = await Promise.all([database.lists.get(id), ensureIdentity()]);
  if (saved === undefined) {
    return "missing";
  }
  return saved.role === "local"
    ? changeHere(id, command, identity)
    : changeThere(saved, command, identity);
};

export const changeList = (id: string, command: ListCommand): Promise<ChangeResult> =>
  inTurn(id, () => change(id, command));

const nameHere = async (saved: SavedList): Promise<string> => {
  const taken = new Set((await database.lists.toArray()).map(({ snapshot }) => snapshot.alias));
  let alias = createListAlias(saved.snapshot.title);
  while (taken.has(alias)) {
    alias = createListAlias(saved.snapshot.title);
  }
  await database.lists.put({ ...saved, snapshot: { ...saved.snapshot, alias } });
  return alias;
};

const nameThere = async ({ id }: SavedList): Promise<string | null> => {
  const auth = await authorize(await ensureIdentity(), (signer) =>
    aliasSigningPayload({ listId: id, ...signer }),
  );
  const result = await ask(Api.NameList, { listId: id, auth });
  if (result.status !== "ok") {
    throw new Error(`The list could not be named: ${result.status}`);
  }
  await savePublished(result.snapshot);
  return result.snapshot.alias;
};

/** Gives a list a readable address after its title, unless it has one, and gives it back. */
export const nameList = (id: string): Promise<string | null> =>
  inTurn(id, async () => {
    const saved = await database.lists.get(id);
    if (saved === undefined || saved.snapshot.alias !== null) {
      return saved?.snapshot.alias ?? null;
    }
    return saved.role === "local" ? nameHere(saved) : nameThere(saved);
  });

/** Puts a local list on the server, as a user it makes there when this is their first. */
export const publishList = (id: string, username: string): Promise<PublishResult> =>
  inTurn(id, async () => {
    const [saved, identity] = await Promise.all([database.lists.get(id), ensureIdentity()]);
    if (saved === undefined) {
      return "missing";
    }
    const { snapshot } = saved;
    const publishId = `local-migration:${id}`;
    const auth = await authorize(identity, (signer) =>
      listPublishSigningPayload({
        listId: id,
        migrationId: publishId,
        snapshot,
        ...signer,
        username,
      }),
    );
    const { userPublicKey, devicePublicKey } = identity;
    const result = await ask(Api.PublishList, {
      snapshot,
      publishId,
      auth: { ...auth, userPublicKey, devicePublicKey, username },
    });
    if (result.status === "unauthorized") {
      return "unauthorized";
    }
    // The server made the user before it looked at the list.
    await updateIdentity({ username, isRemote: true });
    switch (result.status) {
      case "imported":
      case "already-imported":
        await database.lists.put({ id, role: "owner", snapshot: result.snapshot });
        return "ok";
      case "conflict":
      case "alias-conflict":
        return result.status;
    }
  });

/** Its owner deletes a list for everyone; anyone else only drops it from their own. */
export const removeList = async (id: string): Promise<void> => {
  const [saved, identity] = await Promise.all([database.lists.get(id), ensureIdentity()]);
  // A browser without a user only has a copy of a shared list.
  if (saved !== undefined && saved.role !== "local" && identity.isRemote) {
    const auth = await authorize(identity, (signer) =>
      listDeletionSigningPayload({ listId: id, ...signer }),
    );
    const { status } = await ask(Api.RemoveList, { listId: id, auth });
    if (status === "unauthorized") {
      throw new Error("The server refused to remove the list");
    }
  }
  await database.lists.delete(id);
};

/** Brings the user's published lists to this browser. */
export const syncLists = async (): Promise<void> => {
  const identity = await ensureIdentity();
  if (!identity.isRemote) {
    return;
  }
  const auth = await authorize(identity, userListsSigningPayload);
  const result = await ask(Api.ReadUserLists, { auth });
  if (result.status !== "ok") {
    return;
  }
  const owned = new Set(result.owned);
  await Promise.all(
    result.snapshots.map((snapshot) =>
      savePublished(snapshot, owned.has(snapshot.id) ? "owner" : "collaborator"),
    ),
  );
  await database.lists.bulkDelete([...result.missing]);
};

export const readItemHistory = async (
  listId: string,
  itemId: string,
  beforeRevision: number | null,
) => {
  const result = await ask(Api.ReadItemHistory, { listId, itemId, beforeRevision });
  if (result.status === "missing") {
    throw new Error("The list no longer exists");
  }
  return result.page;
};
