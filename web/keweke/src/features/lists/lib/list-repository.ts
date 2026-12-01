import {
  aliasSigningPayload,
  listDeletionSigningPayload,
  listMutationSigningPayload,
  listPublishSigningPayload,
} from "@jfa.dev/common/crypto";
import type { ListIdentity } from "@jfa.dev/common/identities";
import type {
  ApplyMutationResult,
  ImportSnapshotResult,
  ListBackend,
  ListCommand,
  ListItemHistoryPage,
  ListMutation,
  ListSnapshot,
} from "@jfa.dev/common/lists";
import { uuidv7 } from "uuidv7";

import {
  confirmRemoteUsername,
  ensureLocalIdentity,
  signLocalPayload,
} from "@/features/auth/lib/local-identity";
import type { LocalIdentity } from "@/features/auth/lib/local-identity";
import { removeRemoteList as removeRemoteListRequest } from "@/features/auth/server/users";
import { isUuidV7, normalizeListAddress } from "@/features/lists/lib/list-id";
import {
  applyLocalMutation,
  deleteLocalList,
  ensureLocalListAlias,
  getLocalListByAlias,
  getLocalListRecord,
  markListRemote,
  saveLocalList,
} from "@/features/lists/lib/local-list-store";
import type { LocalListRecord } from "@/features/lists/lib/local-list-store";
import {
  applyRemoteMutation,
  ensureRemoteListAlias,
  getRemoteItemHistory,
  getRemoteList,
  getRemoteListByAlias,
  importRemoteList,
} from "@/features/lists/server/lists";

export interface LoadedList {
  backend: ListBackend;
  snapshot: ListSnapshot;
}

export async function createMutation(
  snapshot: ListSnapshot,
  command: ListCommand,
  identity?: LocalIdentity,
  backend: ListBackend = "local",
): Promise<ListMutation> {
  const localActor: ListIdentity | null = identity?.username
    ? { id: identity.userId, username: identity.username }
    : null;
  const base = {
    id: uuidv7(),
    baseRevision: snapshot.revision,
    actor: localActor,
    auth: null,
    command,
  };

  if (backend === "local") {
    return base;
  }
  if (!identity?.remoteUsername) {
    throw new Error("Set up a named user before changing a remote list");
  }

  const unsignedMutation: ListMutation = {
    ...base,
    actor: { id: identity.userId, username: identity.remoteUsername },
    auth: {
      userId: identity.userId,
      deviceId: identity.deviceId,
      signature: "unsigned-signature-placeholder",
    },
  };
  const signature = await signLocalPayload(listMutationSigningPayload(unsignedMutation));
  return {
    ...unsignedMutation,
    auth: {
      userId: identity.userId,
      deviceId: identity.deviceId,
      signature,
    },
  };
}

function migrationIdForList(listId: string): string {
  return `local-migration:${listId.toLowerCase()}`;
}

export async function loadList(listAddress: string): Promise<LoadedList | null> {
  const normalizedAddress = normalizeListAddress(listAddress);
  if (!isUuidV7(normalizedAddress)) {
    const localRecord = await getLocalListByAlias(normalizedAddress);
    if (localRecord?.backend === "local") {
      return { backend: localRecord.backend, snapshot: localRecord.snapshot };
    }
    if (localRecord?.backend === "remote") {
      return loadCanonicalList(localRecord.snapshot.id, localRecord);
    }

    try {
      const remoteSnapshot = await getRemoteListByAlias({ data: normalizedAddress });
      if (!remoteSnapshot) {
        return null;
      }
      await markListRemote(remoteSnapshot);
      return { backend: "remote", snapshot: remoteSnapshot };
    } catch {
      throw new Error("Remote list service is unavailable");
    }
  }

  return loadCanonicalList(normalizedAddress);
}

async function loadCanonicalList(
  listId: string,
  cachedRecord?: LocalListRecord,
): Promise<LoadedList | null> {
  const localRecord = cachedRecord ?? (await getLocalListRecord(listId));
  if (localRecord?.backend === "local") {
    return { backend: localRecord.backend, snapshot: localRecord.snapshot };
  }

  let remoteSnapshot: ListSnapshot | null;
  try {
    remoteSnapshot = await getRemoteList({ data: listId });
  } catch {
    if (localRecord?.backend === "remote") {
      return { backend: "remote", snapshot: localRecord.snapshot };
    }
    throw new Error("Remote list service is unavailable");
  }

  if (!remoteSnapshot) {
    if (localRecord?.backend === "remote") {
      await deleteLocalList(listId);
    }
    return null;
  }

  await markListRemote(remoteSnapshot);
  return { backend: "remote", snapshot: remoteSnapshot };
}

export async function applyMutation(
  listId: string,
  backend: ListBackend,
  mutation: ListMutation,
): Promise<ApplyMutationResult> {
  if (backend === "local") {
    return applyLocalMutation(listId, mutation);
  }

  return applyRemoteMutation({ data: { listId, mutation } });
}

export async function getItemHistory(
  listId: string,
  itemId: string,
  options: { beforeRevision?: number; limit?: number } = {},
): Promise<ListItemHistoryPage> {
  const result = await getRemoteItemHistory({
    data: { listId, itemId, beforeRevision: options.beforeRevision, limit: options.limit },
  });
  if (result.status === "missing") {
    throw new Error("This list no longer exists");
  }
  return result.page;
}

export async function migrateList(snapshot: ListSnapshot): Promise<ImportSnapshotResult> {
  const identity = await ensureLocalIdentity();
  if (!identity?.username) {
    throw new Error("Set up a username before publishing a list");
  }
  const migrationId = migrationIdForList(snapshot.id);
  const unsignedAuth = {
    userId: identity.userId,
    deviceId: identity.deviceId,
    userPublicKey: identity.userPublicKey,
    devicePublicKey: identity.devicePublicKey,
    username: identity.remoteUsername ?? identity.username,
    signature: "unsigned-signature-placeholder",
  };
  const signature = await signLocalPayload(
    listPublishSigningPayload({
      listId: snapshot.id,
      migrationId,
      snapshot,
      userId: unsignedAuth.userId,
      deviceId: unsignedAuth.deviceId,
      username: unsignedAuth.username,
    }),
  );
  const result = await importRemoteList({
    data: {
      listId: snapshot.id,
      migrationId,
      snapshot,
      auth: { ...unsignedAuth, signature },
    },
  });

  if (result.status === "unauthorized") {
    return result;
  }
  if (result.status !== "conflict" && result.status !== "alias-conflict") {
    await saveLocalList(result.snapshot, "remote");
  }
  await confirmRemoteUsername(unsignedAuth.username);

  return result;
}

export async function ensureListAlias(
  backend: ListBackend,
  snapshot: ListSnapshot,
): Promise<{ status: "created" | "existing"; snapshot: ListSnapshot }> {
  if (snapshot.alias !== null) {
    return { status: "existing", snapshot };
  }

  if (backend === "local") {
    const nextSnapshot = await ensureLocalListAlias(snapshot.id);
    if (!nextSnapshot) {
      throw new Error("Local list is unavailable");
    }
    return {
      status: "created",
      snapshot: nextSnapshot,
    };
  }

  const identity = await ensureLocalIdentity();
  if (!identity?.remoteUsername) {
    throw new Error("Set up a named user before changing a remote list");
  }
  const authWithoutSignature = {
    userId: identity.userId,
    deviceId: identity.deviceId,
    signature: "unsigned-signature-placeholder",
  };
  const signature = await signLocalPayload(
    aliasSigningPayload({
      listId: snapshot.id,
      userId: authWithoutSignature.userId,
      deviceId: authWithoutSignature.deviceId,
    }),
  );
  const result = await ensureRemoteListAlias({
    data: { listId: snapshot.id, auth: { ...authWithoutSignature, signature } },
  });
  if (result.status === "missing") {
    throw new Error("This list no longer exists");
  }
  if (result.status === "unauthorized") {
    throw new Error("The remote user could not authorize this change");
  }
  await saveLocalList(result.snapshot, "remote");
  return result;
}

export async function removeRemoteList(
  listId: string,
): Promise<"deleted" | "forgotten" | "missing"> {
  const identity = await ensureLocalIdentity();
  if (!identity?.remoteUsername) {
    throw new Error("Set up a named user before removing a remote list");
  }

  const authWithoutSignature = {
    userId: identity.userId,
    deviceId: identity.deviceId,
    signature: "unsigned-signature-placeholder",
  };
  const signature = await signLocalPayload(
    listDeletionSigningPayload({
      listId,
      userId: authWithoutSignature.userId,
      deviceId: authWithoutSignature.deviceId,
    }),
  );
  const result = await removeRemoteListRequest({
    data: { listId, auth: { ...authWithoutSignature, signature } },
  });
  if (result.status === "unauthorized") {
    throw new Error("The remote user could not authorize this change");
  }
  await deleteLocalList(listId);
  return result.status;
}
