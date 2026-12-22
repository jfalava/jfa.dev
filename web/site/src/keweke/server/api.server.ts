import { isListAlias } from "@jfa.dev/common/aliases";
import {
  aliasSigningPayload,
  deviceForgetSigningPayload,
  deviceRevocationSigningPayload,
  listDeletionSigningPayload,
  listPublishSigningPayload,
  pairingApprovalSigningPayload,
  passkeyDeleteSigningPayload,
  passkeyListSigningPayload,
  userCreateSigningPayload,
  userDeleteSigningPayload,
  userListsSigningPayload,
  userRenameSigningPayload,
} from "@jfa.dev/common/crypto";
import { listIdSchema } from "@jfa.dev/common/lists";
import type { ListSnapshot } from "@jfa.dev/common/lists";
import { Result, Schema } from "effect";

import * as Api from "../api.ts";

import { finishAdoption, finishPasskey, startAdoption, startPasskey } from "./passkeys.server.ts";
import { directoryOf, readList, withHistoryNames, withNames } from "./remote-list.ts";

/** Answers the browser's calls (../api.ts) from Keweke's Durable Objects. */

type Endpoint = (request: Request, env: Cloudflare.Env) => Promise<Response>;

const endpoints = new Map<string, Endpoint>();

const answer = <Input, Output>(
  contract: Api.Contract<Input, Output>,
  run: (input: Input, env: Cloudflare.Env, request: Request) => Promise<Output>,
) => {
  const decode = Schema.decodeUnknownResult(contract.input);
  const encode = Schema.encodeSync(contract.output);
  endpoints.set(contract.name, async (request, env) => {
    const input = decode(await request.json().catch(() => undefined));
    return Result.isFailure(input)
      ? new Response("Bad request", { status: 400 })
      : Response.json(encode(await run(input.success, env, request)), {
          headers: { "cache-control": "no-store" },
        });
  });
};

const UNAUTHORIZED = { status: "unauthorized" } as const;

const userOf = (env: Cloudflare.Env, { userId }: { readonly userId: string }) =>
  env.KEWEKE_USERS.getByName(userId);

/** The user and device a signature speaks for. */
const signerOf = ({
  userId,
  deviceId,
}: {
  readonly userId: string;
  readonly deviceId: string;
}) => ({
  userId,
  deviceId,
});

// LISTS

answer(Api.ReadList, async ({ address }, env) => {
  const id = isListAlias(address) ? await directoryOf(env).getListId(address) : address;
  return id !== null && Schema.is(listIdSchema)(id) ? readList(env, id) : null;
});

answer(Api.ChangeList, async ({ listId, mutation }, env) => {
  const result = await env.KEWEKE_LISTS.getByName(listId).applyMutation(listId, mutation);
  return "snapshot" in result
    ? { status: result.status, snapshot: await withNames(env, result.snapshot) }
    : result;
});

answer(Api.PublishList, async ({ snapshot, publishId, auth }, env) => {
  const payload = listPublishSigningPayload({
    listId: snapshot.id,
    migrationId: publishId,
    snapshot,
    ...signerOf(auth),
    username: auth.username,
  });
  // Checked before the alias is claimed, so that no one can take an alias unsigned.
  const authorized = await userOf(env, auth).authorizePublish({ auth, payload });
  if (authorized.status === "unauthorized") {
    return UNAUTHORIZED;
  }
  const list = env.KEWEKE_LISTS.getByName(snapshot.id);
  if (snapshot.alias !== null) {
    const claim = await directoryOf(env).claimAlias(snapshot.id, snapshot.alias);
    if (claim.status === "conflict") {
      return { status: "alias-conflict" as const };
    }
  }
  const result = await list.importSnapshot(snapshot.id, snapshot, publishId, auth, payload);
  return "snapshot" in result && result.status !== "alias-conflict"
    ? { status: result.status, snapshot: await withNames(env, result.snapshot) }
    : UNAUTHORIZED;
});

answer(Api.NameList, async ({ listId, auth }, env) => {
  const list = env.KEWEKE_LISTS.getByName(listId);
  const snapshot = await list.getSnapshot(listId);
  if (snapshot === null) {
    return { status: "missing" as const };
  }
  const user = userOf(env, auth);
  const payload = aliasSigningPayload({ listId, ...signerOf(auth) });
  if ((await user.authorizeMutation({ auth, payload })) === null) {
    return UNAUTHORIZED;
  }
  const { alias } = await directoryOf(env).reserveAlias(listId, snapshot.title);
  const named = await list.setAlias(listId, alias);
  if (named === null) {
    return { status: "missing" as const };
  }
  await user.recordListTouched(listId);
  return { status: "ok" as const, snapshot: await withNames(env, named) };
});

answer(Api.RemoveList, async ({ listId, auth }, env) =>
  userOf(env, auth).removeList({
    auth,
    listId,
    payload: listDeletionSigningPayload({ listId, ...signerOf(auth) }),
  }),
);

answer(Api.ReadItemHistory, async ({ listId, itemId, beforeRevision }, env) => {
  const result = await env.KEWEKE_LISTS.getByName(listId).getItemHistory(listId, {
    itemId,
    beforeRevision,
  });
  return result.status === "missing"
    ? { status: "missing" as const }
    : { status: "ok" as const, page: await withHistoryNames(env, result.page) };
});

// USERS

answer(Api.ReadUser, async ({ userId }, env) => userOf(env, { userId }).getProfile(userId));

answer(Api.CreateUser, async ({ auth }, env) =>
  userOf(env, auth).createUser({
    auth,
    payload: userCreateSigningPayload({
      ...signerOf(auth),
      userPublicKey: auth.userPublicKey,
      devicePublicKey: auth.devicePublicKey,
      username: auth.username,
    }),
  }),
);

answer(Api.RenameUser, async ({ auth, username }, env) => {
  const payload = userRenameSigningPayload({ ...signerOf(auth), username });
  const profile = await userOf(env, auth).updateUsername({ auth, username, payload });
  return profile === null ? UNAUTHORIZED : { status: "ok" as const, profile };
});

answer(Api.DeleteUser, async ({ auth }, env) =>
  userOf(env, auth).deleteAccount({ auth, payload: userDeleteSigningPayload(signerOf(auth)) }),
);

answer(Api.ReadUserLists, async ({ auth }, env) => {
  const index = await userOf(env, auth).getListIndex({
    auth,
    payload: userListsSigningPayload(signerOf(auth)),
  });
  if (index === null) {
    return UNAUTHORIZED;
  }
  const lists = await Promise.all(
    index.map(async ({ listId, role }) => ({
      listId,
      role,
      snapshot: await readList(env, listId),
    })),
  );
  return {
    status: "ok" as const,
    snapshots: lists
      .map(({ snapshot }) => snapshot)
      .filter((snapshot): snapshot is ListSnapshot => snapshot !== null),
    missing: lists.filter(({ snapshot }) => snapshot === null).map(({ listId }) => listId),
    owned: lists.filter(({ role }) => role === "owner").map(({ listId }) => listId),
  };
});

answer(Api.RevokeDevice, async ({ auth, targetDeviceId }, env) => {
  const approver = { userId: auth.userId, approverDeviceId: auth.deviceId, targetDeviceId };
  const profile = await userOf(env, auth).revokeDevice({
    ...approver,
    signature: auth.signature,
    payload: deviceRevocationSigningPayload(approver),
  });
  return profile === null ? UNAUTHORIZED : { status: "ok" as const, profile };
});

answer(Api.ForgetDevice, async ({ auth, targetDeviceId }, env) => {
  const approver = { userId: auth.userId, approverDeviceId: auth.deviceId, targetDeviceId };
  const profile = await userOf(env, auth).forgetDevice({
    ...approver,
    signature: auth.signature,
    payload: deviceForgetSigningPayload(approver),
  });
  return profile === null ? UNAUTHORIZED : { status: "ok" as const, profile };
});

// PAIRING

answer(Api.StartPairing, async (input, env) =>
  env.KEWEKE_PAIRING.getByName(input.code).start(input),
);

answer(Api.ReadPairing, async ({ code }, env) =>
  env.KEWEKE_PAIRING.getByName(code).getStatus(code),
);

answer(Api.ApprovePairing, async ({ auth, ...target }, env) => {
  const approval = { ...target, userId: auth.userId, approverDeviceId: auth.deviceId };
  const result = await env.KEWEKE_PAIRING.getByName(target.code).approve({
    ...approval,
    signature: auth.signature,
    payload: pairingApprovalSigningPayload(approval),
  });
  return result.status === "unauthorized" ? UNAUTHORIZED : result;
});

// PASSKEYS

answer(Api.StartPasskey, async (input, env) => startPasskey(input, env));
answer(Api.FinishPasskey, async (input, env, request) => finishPasskey(input, env, request));
answer(Api.StartAdoption, async (input, env) => startAdoption(input, env));
answer(Api.FinishAdoption, async (input, env, request) => finishAdoption(input, env, request));

answer(Api.ReadPasskeys, async ({ auth }, env) => {
  const payload = passkeyListSigningPayload(signerOf(auth));
  const passkeys = await userOf(env, auth).listPasskeys({ auth, payload });
  return passkeys === null ? UNAUTHORIZED : { status: "ok" as const, passkeys };
});

answer(Api.DeletePasskey, async ({ auth, credentialId }, env) => {
  const payload = passkeyDeleteSigningPayload({ ...signerOf(auth), credentialId });
  const passkeys = await userOf(env, auth).deletePasskey({ auth, credentialId, payload });
  return passkeys === null ? UNAUTHORIZED : { status: "ok" as const, passkeys };
});

// REQUESTS

const LIVE = /^\/api\/keweke\/lists\/([\da-f-]{36})\/live$/i;

/** Answers a request under `/api/keweke/`. */
export const answerKeweke = async (
  request: Request,
  env: Cloudflare.Env,
  path: string,
): Promise<Response> => {
  const live = LIVE.exec(path)?.[1];
  if (live !== undefined) {
    const listId = Schema.decodeResult(listIdSchema)(live);
    return Result.isSuccess(listId)
      ? env.KEWEKE_LISTS.getByName(listId.success).fetch(request)
      : new Response("Not found", { status: 404 });
  }
  const endpoint = endpoints.get(path.slice(Api.API_PATH.length));
  if (endpoint === undefined) {
    return new Response("Not found", { status: 404 });
  }
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  }
  // Another site's page can't send this type without a preflight, which no one here answers.
  if (request.headers.get("content-type") !== "application/json") {
    return new Response("Expected JSON", { status: 415 });
  }
  try {
    return await endpoint(request, env);
  } catch (error) {
    // oxlint-disable-next-line eslint/no-console -- Workers Logs collects console output; the browser is told only that the call failed.
    console.error(`Keweke could not answer ${path}`, error);
    return new Response("Internal error", { status: 500 });
  }
};
