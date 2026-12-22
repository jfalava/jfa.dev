import { applyListMutation, listLiveMessageSchema } from "@jfa.dev/common/lists";
import type { ListLiveMessage } from "@jfa.dev/common/lists";
import { Effect, Option, Queue, Schema, Stream } from "effect";

import { ReadList, livePath } from "../api.ts";
import type { LiveStatus } from "../model.ts";

import { ask } from "./request.ts";
import { database, savePublished } from "./storage.ts";

/**
 * A published list's live connection. Its messages go to storage, where every page reads them,
 * so all the tabs that show one list share one connection. It opens with the first of them and
 * closes with the last.
 */

type Connection = {
  status: LiveStatus;
  readonly listeners: Set<(status: LiveStatus) => void>;
  socket: WebSocket | undefined;
  attempts: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** Messages are stored in the order they came. */
  stored: Promise<void>;
};

const connections = new Map<string, Connection>();

const MAX_DELAY = 30_000;

const decodeMessage = Schema.decodeUnknownOption(Schema.fromJsonString(listLiveMessageSchema));

const report = (connection: Connection, status: LiveStatus) => {
  connection.status = status;
  for (const listener of connection.listeners) {
    listener(status);
  }
};

const refresh = async (listId: string): Promise<boolean> => {
  const snapshot = await ask(ReadList, { address: listId });
  if (snapshot === null) {
    return false;
  }
  await savePublished(snapshot);
  return true;
};

const store = async (listId: string, message: ListLiveMessage): Promise<void> => {
  if (message.type === "snapshot") {
    await savePublished(message.snapshot);
  } else if (message.type === "mutation") {
    const { mutation, appliedAt } = message;
    const isBehind = await database.transaction("rw", database.lists, async () => {
      const saved = await database.lists.get(listId);
      if (saved === undefined || saved.snapshot.revision > mutation.baseRevision) {
        return false;
      }
      const snapshot = applyListMutation(saved.snapshot, mutation, appliedAt);
      if (snapshot !== null) {
        await database.lists.put({ ...saved, snapshot });
      }
      return snapshot === null;
    });
    if (isBehind) {
      await refresh(listId);
    }
  }
};

const end = async (listId: string, connection: Connection) => {
  await database.lists.delete(listId);
  report(connection, "gone");
};

const connect = (listId: string, connection: Connection) => {
  clearTimeout(connection.timer);
  report(connection, "connecting");
  const url = new URL(livePath(listId), location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(url);
  connection.socket = socket;
  // A socket that was closed or replaced still has its last events to give.
  const isCurrent = () => connection.socket === socket;
  let hasOpened = false;

  socket.addEventListener("open", () => {
    if (isCurrent()) {
      hasOpened = true;
      connection.attempts = 0;
      report(connection, "connected");
    }
  });
  socket.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
    const message = Option.getOrUndefined(decodeMessage(data));
    if (!isCurrent() || message === undefined) {
      return;
    }
    if (message.type === "deleted") {
      connection.socket = undefined;
      void connection.stored.then(() => end(listId, connection));
      return;
    }
    // The next message, or the next connection's snapshot, makes up for one that failed.
    connection.stored = connection.stored.then(() => store(listId, message)).catch(() => undefined);
  });
  const drop = () => {
    report(connection, "dropped");
    const delay = Math.min(MAX_DELAY, 1000 * 2 ** connection.attempts);
    connection.attempts += 1;
    connection.timer = setTimeout(() => connect(listId, connection), delay);
  };
  socket.addEventListener("close", () => {
    if (!isCurrent()) {
      return;
    }
    if (hasOpened) {
      drop();
      return;
    }
    // A refused connection does not say why. The list may have been deleted.
    void refresh(listId).then(
      (exists) => (isCurrent() ? (exists ? drop() : end(listId, connection)) : undefined),
      () => (isCurrent() ? drop() : undefined),
    );
  });
};

const join = (listId: string, listener: (status: LiveStatus) => void) => {
  let connection = connections.get(listId);
  if (connection === undefined) {
    connection = {
      status: "connecting",
      listeners: new Set(),
      socket: undefined,
      attempts: 0,
      timer: undefined,
      stored: Promise.resolve(),
    };
    connections.set(listId, connection);
    connect(listId, connection);
  }
  connection.listeners.add(listener);
  listener(connection.status);
  return connection;
};

const leave = (listId: string, connection: Connection, listener: (status: LiveStatus) => void) => {
  connection.listeners.delete(listener);
  if (connection.listeners.size === 0) {
    connections.delete(listId);
    clearTimeout(connection.timer);
    const { socket } = connection;
    connection.socket = undefined;
    socket?.close(1000);
  }
};

/** A published list's connection while it runs, by its status. */
export const liveList = (listId: string): Stream.Stream<LiveStatus> =>
  Stream.callback<LiveStatus>((queue) => {
    const listener = (status: LiveStatus) => Queue.offerUnsafe(queue, status);
    return Effect.acquireRelease(
      Effect.sync(() => join(listId, listener)),
      (connection) => Effect.sync(() => leave(listId, connection, listener)),
    );
  });

/** Connects again without waiting for the next attempt. */
export const reconnect = (listId: string): void => {
  const connection = connections.get(listId);
  if (connection?.status === "dropped") {
    connection.attempts = 0;
    connect(listId, connection);
  }
};
