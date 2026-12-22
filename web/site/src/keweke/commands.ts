import {
  listCommandSchema,
  listItemFieldsSchema,
  listItemHistoryPageSchema,
} from "@jfa.dev/common/lists";
import type { ListCommand } from "@jfa.dev/common/lists";
import { Effect, Layer, Schema, Stream } from "effect";
import { Command } from "effect/ui";

import { ChangeResult, PublishResult, SavedList } from "./model.ts";
import type { LiveStatus, Person } from "./model.ts";

/**
 * The work the pages of Keweke's lists ask for, and what they watch. The client code, its storage and its
 * keys load on first use, in the browser alone.
 */

const lists = () => import("./client/lists.ts");
const storage = () => import("./client/storage.ts");

export const Failed = Schema.Literal("failed");

/** Runs browser work whose failure the page reports in its own words. */
export const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: () => "failed" as const });

// WHAT THE PAGES WATCH

const once = <A>(load: () => Promise<Stream.Stream<A>>): Stream.Stream<A> =>
  Stream.unwrap(Effect.promise(load));

/** This browser's lists, last changed first, or `undefined` when its storage is blocked. */
export const watchLists: Stream.Stream<ReadonlyArray<SavedList> | undefined> = once(
  async () => (await storage()).savedLists,
);

/** One list, `null` once it is gone, or `undefined` when the storage is blocked. */
export const watchList = (id: string): Stream.Stream<SavedList | null | undefined> =>
  once(async () => (await storage()).savedList(id).pipe(Stream.map((saved) => saved?.list)));

/** This browser's user, or `null` before the first visit made one. */
export const watchPerson: Stream.Stream<Person | null> = once(async () =>
  (await storage()).savedIdentity.pipe(
    Stream.map((saved) =>
      saved
        ? {
            userId: saved.userId,
            deviceId: saved.deviceId,
            username: saved.username,
            isRemote: saved.isRemote,
          }
        : null,
    ),
  ),
);

/** A published list's live connection, which stores what it brings (client/live.ts). */
export const watchLive = (id: string): Stream.Stream<LiveStatus> =>
  once(async () => (await import("./client/live.ts")).liveList(id));

// LISTS

/** The id of the list at an address, or `null` when there is none (client/lists.ts). */
export class OpenList extends Command.Service<OpenList>()("keweke/OpenList", {
  args: { address: Schema.String },
  success: Schema.NullOr(Schema.String),
  error: Failed,
}) {}

/** Makes a local list and gives its id. */
export class CreateList extends Command.Service<CreateList>()("keweke/CreateList", {
  args: {},
  success: Schema.String,
  error: Failed,
}) {}

export class RemoveList extends Command.Service<RemoveList>()("keweke/RemoveList", {
  args: { id: Schema.String },
  success: Schema.Void,
  error: Failed,
}) {}

/** Brings the user's published lists here. The lists here serve meanwhile, so it fails quietly. */
export class SyncLists extends Command.Service<SyncLists>()("keweke/SyncLists", {
  args: {},
  success: Schema.Void,
}) {}

/**
 * Changes a list, and gives it as it is after. A page can close as soon as it asked: the change
 * still happens.
 */
export class ChangeList extends Command.Service<ChangeList>()("keweke/ChangeList", {
  args: {
    id: Schema.String,
    command: Schema.toType(listCommandSchema),
    /** Leaves the page as it is for a moment first, so a second tap can't land on another item. */
    isSettling: Schema.Boolean,
  },
  success: Schema.Struct({ status: ChangeResult, list: Schema.NullOr(SavedList) }),
  error: Failed,
}) {}

/** Puts a new item on a list, as `ChangeList` changes one. */
export class AddItem extends Command.Service<AddItem>()("keweke/AddItem", {
  args: { id: Schema.String, item: Schema.toType(listItemFieldsSchema) },
  success: ChangeList.success,
  error: Failed,
}) {}

/** Gives a list a readable address, unless it has one, and gives that address. */
export class NameList extends Command.Service<NameList>()("keweke/NameList", {
  args: { id: Schema.String },
  success: Schema.NullOr(Schema.String),
  error: Failed,
}) {}

export class PublishList extends Command.Service<PublishList>()("keweke/PublishList", {
  args: { id: Schema.String, username: Schema.String },
  success: PublishResult,
  error: Failed,
}) {}

/** Connects a list's live updates again without waiting for the next attempt. */
export class Reconnect extends Command.Service<Reconnect>()("keweke/Reconnect", {
  args: { id: Schema.String },
  success: Schema.Void,
}) {}

export class ReadHistory extends Command.Service<ReadHistory>()("keweke/ReadHistory", {
  args: {
    list: Schema.String,
    item: Schema.String,
    /** Reads the changes before this revision, or the newest ones. */
    before: Schema.NullOr(Schema.Int),
  },
  success: Schema.toType(listItemHistoryPageSchema),
  error: Failed,
}) {}

/** Copies the whole address of one of the site's pages. */
export class CopyLink extends Command.Service<CopyLink>()("keweke/CopyLink", {
  args: { href: Schema.String },
  success: Schema.Void,
  error: Failed,
}) {}

const change = async (id: string, command: ListCommand) => {
  const [{ changeList }, { database }] = await Promise.all([lists(), storage()]);
  const status = await changeList(id, command);
  return { status, list: (await database.lists.get(id)) ?? null };
};

export const listsLayer = Layer.mergeAll(
  OpenList.toLayer(({ address }) => attempt(async () => (await lists()).openList(address))),
  CreateList.toLayer(() => attempt(async () => (await lists()).createList())),
  RemoveList.toLayer(({ id }) => attempt(async () => (await lists()).removeList(id))),
  SyncLists.toLayer(() => Effect.ignore(attempt(async () => (await lists()).syncLists()))),
  ChangeList.toLayer(({ id, command, isSettling }) =>
    attempt(async () => {
      if (isSettling) {
        await Effect.runPromise(Effect.sleep("300 millis"));
      }
      return change(id, command);
    }),
  ),
  AddItem.toLayer(({ id, item }) =>
    attempt(async () => {
      const { uuidv7 } = await import("uuidv7");
      return change(id, { type: "add-item", item: { ...item, id: uuidv7() } });
    }),
  ),
  NameList.toLayer(({ id }) => attempt(async () => (await lists()).nameList(id))),
  PublishList.toLayer(({ id, username }) =>
    attempt(async () => (await lists()).publishList(id, username)),
  ),
  Reconnect.toLayer(({ id }) =>
    Effect.promise(async () => (await import("./client/live.ts")).reconnect(id)),
  ),
  ReadHistory.toLayer(({ list, item, before }) =>
    attempt(async () => (await lists()).readItemHistory(list, item, before)),
  ),
  CopyLink.toLayer(({ href }) =>
    attempt(() => navigator.clipboard.writeText(new URL(href, location.href).href)),
  ),
);
