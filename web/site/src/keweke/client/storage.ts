import type { ListSnapshot } from "@jfa.dev/common/lists";
import { Dexie, liveQuery } from "dexie";
import type { EntityTable } from "dexie";
import { Effect, Queue, Stream } from "effect";

import type { SavedList } from "../model.ts";

/**
 * What Keweke keeps in this browser's IndexedDB: the lists it has, and who it is. Every page
 * reads its lists and its user from here through a live query, so a change from another tab,
 * another window or the server shows everywhere once it is stored. Only the browser loads this
 * module.
 */

export type SavedIdentity = Readonly<{
  key: "current";
  userId: string;
  userPublicKey: string;
  deviceId: string;
  devicePublicKey: string;
  /** Signs this browser's requests. It can't be read out of the browser. */
  devicePrivateKey: CryptoKey;
  username: string | null;
  /** Whether Keweke's server knows the user, so this browser may change published lists. */
  isRemote: boolean;
}>;

/** The databases of the site's earlier version, whose published lists are gone. */
const OLD_DATABASES = ["keweke-local-lists", "keweke-local-identity-v2"];

class KewekeDatabase extends Dexie {
  lists!: EntityTable<SavedList, "id">;
  identity!: EntityTable<SavedIdentity, "key">;

  constructor() {
    super("keweke");
    this.version(1).stores({ lists: "id", identity: "key" });
    // The first visit since the site changed removes what its earlier version left here.
    this.on("populate", () => {
      for (const name of OLD_DATABASES) {
        void Dexie.ignoreTransaction(() => Dexie.delete(name));
      }
    });
  }
}

export const database = new KewekeDatabase();

/** Reads now and after every change to what it read. Gives `undefined` when storage is blocked. */
const watch = <A>(read: () => Promise<A>): Stream.Stream<A | undefined> =>
  Stream.callback<A | undefined>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        liveQuery(read).subscribe({
          next: (value) => Queue.offerUnsafe(queue, value),
          error: () => Queue.offerUnsafe(queue, undefined),
        }),
      ),
      (subscription) => Effect.sync(() => subscription.unsubscribe()),
    ),
  );

/** The lists, last changed first. */
const readLists = async (): Promise<ReadonlyArray<SavedList>> =>
  (await database.lists.toArray()).toSorted((left, right) =>
    right.snapshot.updatedAt.localeCompare(left.snapshot.updatedAt),
  );

export const savedLists = watch(readLists);

export const savedList = (id: string) =>
  watch(async () => ({ list: (await database.lists.get(id)) ?? null }));

export const savedIdentity = watch(async () => (await database.identity.get("current")) ?? null);

/**
 * Keeps the server's list, unless a newer one is stored: answers and live messages can arrive
 * out of order. A list that is still local never becomes published this way.
 */
export const savePublished = (
  snapshot: ListSnapshot,
  role?: "owner" | "collaborator",
): Promise<void> =>
  database.transaction("rw", database.lists, async () => {
    const saved = await database.lists.get(snapshot.id);
    if (saved?.role === "local" || (saved?.snapshot.revision ?? -1) > snapshot.revision) {
      return;
    }
    await database.lists.put({
      id: snapshot.id,
      role: role ?? saved?.role ?? "collaborator",
      snapshot,
    });
  });
