import { listLiveMessageSchema } from "@jfa.dev/common/lists";
import type { ListSnapshot, LiveListMutation } from "@jfa.dev/common/lists";
import * as Predicate from "effect/Predicate";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { appPath } from "@/app/lib/site-paths";

export type RemoteListLiveHandlers = {
  onSnapshot: (snapshot: ListSnapshot) => void;
  onMutation: (mutation: LiveListMutation, appliedAt: string) => void;
  onDeleted: () => void;
  onOpen?: () => void;
  onClose?: (event: CloseEvent) => void;
};

export function openRemoteListLiveSession(
  listId: string,
  handlers: RemoteListLiveHandlers,
): WebSocket {
  const url = new URL(
    appPath(`/api/lists/${encodeURIComponent(listId)}/live`),
    window.location.href,
  );
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const webSocket = new WebSocket(url);

  webSocket.addEventListener("open", () => handlers.onOpen?.());
  webSocket.addEventListener("close", (event) => handlers.onClose?.(event));
  webSocket.addEventListener("message", (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (!Predicate.isString(data)) {
      return;
    }

    let value: unknown;
    try {
      // SAFETY: The parsed WebSocket payload is validated by listLiveMessageSchema below.
      value = JSON.parse(data) as unknown;
    } catch {
      return;
    }

    const message = Schema.decodeUnknownResult(listLiveMessageSchema)(value);
    if (Result.isFailure(message)) {
      return;
    }

    if (message.success.type === "snapshot") {
      handlers.onSnapshot(message.success.snapshot);
    } else if (message.success.type === "mutation") {
      handlers.onMutation(message.success.mutation, message.success.appliedAt);
    } else {
      handlers.onDeleted();
    }
  });

  return webSocket;
}
