import {
  identityAuthSchema,
  identityIdSchema,
  pairingCodeSchema,
  passkeyAuthenticationSchema,
  passkeyCredentialIdSchema,
  passkeyProfileSchema,
  passkeyRegistrationSchema,
  passkeySessionIdSchema,
  publicKeySchema,
  publishAuthSchema,
  signatureSchema,
  userProfileSchema,
  usernameSchema,
} from "@jfa.dev/common/identities";
import {
  listIdSchema,
  listItemHistoryPageSchema,
  listMutationSchema,
  listSnapshotSchema,
} from "@jfa.dev/common/lists";
import { Schema } from "effect";

/**
 * What the browser may ask Keweke's server, each a JSON POST to `/api/keweke/<name>`. The
 * browser signs what changes a list or a user (`auth`), and the user's Durable Object checks
 * the signature. A signature travels in the body, so no log of addresses holds one.
 */

export type Contract<Input, Output> = Readonly<{
  name: string;
  input: Schema.Codec<Input, unknown>;
  output: Schema.Codec<Output, unknown>;
}>;

const contract = <Input, Output>(
  name: string,
  input: Schema.Codec<Input, unknown>,
  output: Schema.Codec<Output, unknown>,
): Contract<Input, Output> => ({ name, input, output });

export const API_PATH = "/api/keweke/";

/** The WebSocket that sends a published list and each change to it. */
export const livePath = (listId: string) => `${API_PATH}lists/${listId}/live`;

/** An answer that carries nothing but how it went. */
const Status = <const Name extends string>(...names: ReadonlyArray<Name>) =>
  Schema.Struct({ status: Schema.Literals(names) });

const WithList = <const Name extends string>(...names: ReadonlyArray<Name>) =>
  Schema.Struct({ status: Schema.Literals(names), snapshot: listSnapshotSchema });

const WithProfile = <const Name extends string>(...names: ReadonlyArray<Name>) =>
  Schema.Struct({ status: Schema.Literals(names), profile: userProfileSchema });

// LISTS

/** A published list by its id or its alias. */
export const ReadList = contract(
  "read-list",
  Schema.Struct({ address: Schema.String.check(Schema.isMaxLength(64)) }),
  Schema.NullOr(listSnapshotSchema),
);

/** `conflict` gives the list as it is now, which the change did not start from. */
export const ChangeList = contract(
  "change-list",
  Schema.Struct({ listId: listIdSchema, mutation: listMutationSchema }),
  Schema.Union([WithList("ok", "conflict"), Status("missing", "unauthorized")]),
);

/** `publishId` marks one publication, so that a repeated request is not a conflict. */
export const PublishList = contract(
  "publish-list",
  Schema.Struct({
    snapshot: listSnapshotSchema,
    publishId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(128)),
    auth: publishAuthSchema,
  }),
  Schema.Union([
    WithList("imported", "already-imported", "conflict"),
    Status("alias-conflict", "unauthorized"),
  ]),
);

/** Gives a published list a readable address after its title, unless it has one. */
export const NameList = contract(
  "name-list",
  Schema.Struct({ listId: listIdSchema, auth: identityAuthSchema }),
  Schema.Union([WithList("ok"), Status("missing", "unauthorized")]),
);

/** Its owner deletes a published list; anyone else drops it from their own lists. */
export const RemoveList = contract(
  "remove-list",
  Schema.Struct({ listId: listIdSchema, auth: identityAuthSchema }),
  Status("deleted", "forgotten", "missing", "unauthorized"),
);

export const ReadItemHistory = contract(
  "read-item-history",
  Schema.Struct({
    listId: listIdSchema,
    itemId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(128)),
    beforeRevision: Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  }),
  Schema.Union([
    Schema.Struct({ status: Schema.Literal("ok"), page: listItemHistoryPageSchema }),
    Status("missing"),
  ]),
);

// USERS

export const ReadUser = contract(
  "read-user",
  Schema.Struct({ userId: identityIdSchema }),
  Schema.NullOr(userProfileSchema),
);

export const CreateUser = contract(
  "create-user",
  Schema.Struct({ auth: publishAuthSchema }),
  Schema.Union([WithProfile("created", "existing"), Status("conflict", "unauthorized")]),
);

export const RenameUser = contract(
  "rename-user",
  Schema.Struct({ auth: identityAuthSchema, username: usernameSchema }),
  Schema.Union([WithProfile("ok"), Status("unauthorized")]),
);

export const DeleteUser = contract(
  "delete-user",
  Schema.Struct({ auth: identityAuthSchema }),
  Status("deleted", "failed", "unauthorized"),
);

/** The published lists a user made or changed. `missing` were deleted since. */
export const ReadUserLists = contract(
  "read-user-lists",
  Schema.Struct({ auth: identityAuthSchema }),
  Schema.Union([
    Schema.Struct({
      status: Schema.Literal("ok"),
      snapshots: Schema.Array(listSnapshotSchema),
      missing: Schema.Array(listIdSchema),
      owned: Schema.Array(listIdSchema),
    }),
    Status("unauthorized"),
  ]),
);

const TargetDevice = Schema.Struct({ auth: identityAuthSchema, targetDeviceId: identityIdSchema });

export const RevokeDevice = contract(
  "revoke-device",
  TargetDevice,
  Schema.Union([WithProfile("ok"), Status("unauthorized")]),
);

/** Takes a revoked device off the list of them. */
export const ForgetDevice = contract(
  "forget-device",
  TargetDevice,
  Schema.Union([WithProfile("ok"), Status("unauthorized")]),
);

// PAIRING

const pairing = {
  code: pairingCodeSchema,
  targetDeviceId: identityIdSchema,
  targetDevicePublicKey: publicKeySchema,
};

export const PairingStatus = Schema.Union([
  Schema.Struct({ status: Schema.Literals(["missing", "expired"]), code: pairingCodeSchema }),
  Schema.Struct({ status: Schema.Literal("pending"), ...pairing, expiresAt: Schema.String }),
  Schema.Struct({
    status: Schema.Literal("approved"),
    ...pairing,
    expiresAt: Schema.String,
    profile: userProfileSchema,
  }),
]);
export type PairingStatus = typeof PairingStatus.Type;

/** A new browser asks to join a user, under a code its owner types into an accepted one. */
export const StartPairing = contract("start-pairing", Schema.Struct(pairing), PairingStatus);

export const ReadPairing = contract(
  "read-pairing",
  Schema.Struct({ code: pairingCodeSchema }),
  PairingStatus,
);

export const ApprovePairing = contract(
  "approve-pairing",
  Schema.Struct({ ...pairing, auth: identityAuthSchema }),
  Schema.Union([PairingStatus, Status("unauthorized")]),
);

// PASSKEYS

export const StartPasskey = contract(
  "start-passkey",
  Schema.Struct({ auth: identityAuthSchema }),
  Schema.Union([
    Schema.Struct({
      status: Schema.Literal("ready"),
      sessionId: passkeySessionIdSchema,
      challenge: Schema.String,
      userId: identityIdSchema,
      username: usernameSchema,
    }),
    Status("unauthorized"),
  ]),
);

export const FinishPasskey = contract(
  "finish-passkey",
  Schema.Struct({
    sessionId: passkeySessionIdSchema,
    auth: identityAuthSchema,
    registration: passkeyRegistrationSchema,
  }),
  Status("registered", "existing", "expired", "invalid", "unauthorized"),
);

/** A new browser joins the user whose passkey its owner holds. */
export const StartAdoption = contract(
  "start-adoption",
  Schema.Struct({ targetDeviceId: identityIdSchema, targetDevicePublicKey: publicKeySchema }),
  Schema.Struct({ sessionId: passkeySessionIdSchema, challenge: Schema.String }),
);

export const FinishAdoption = contract(
  "finish-adoption",
  Schema.Struct({
    sessionId: passkeySessionIdSchema,
    authentication: passkeyAuthenticationSchema,
    deviceSignature: signatureSchema,
  }),
  Schema.Union([WithProfile("adopted"), Status("expired", "invalid", "unauthorized")]),
);

const Passkeys = Schema.Union([
  Schema.Struct({ status: Schema.Literal("ok"), passkeys: Schema.Array(passkeyProfileSchema) }),
  Status("unauthorized"),
]);

export const ReadPasskeys = contract(
  "read-passkeys",
  Schema.Struct({ auth: identityAuthSchema }),
  Passkeys,
);

export const DeletePasskey = contract(
  "delete-passkey",
  Schema.Struct({ auth: identityAuthSchema, credentialId: passkeyCredentialIdSchema }),
  Passkeys,
);
