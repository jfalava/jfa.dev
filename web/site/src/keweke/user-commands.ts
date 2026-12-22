import { passkeyProfileSchema, userProfileSchema } from "@jfa.dev/common/identities";
import { preferenceCookies, writePreference } from "@jfa.dev/common/preferences";
import { Effect, Layer, Predicate, Schedule, Schema, Stream } from "effect";
import { Command, UiSchema } from "effect/ui";

import { PairingStatus, ReadPairing } from "./api.ts";
import { Failed, attempt } from "./commands.ts";
import { Locale } from "./text/locale.ts";

/** The work of Keweke's user page. It loads in the browser alone, as the lists' does (commands.ts). */

const users = () => import("./client/users.ts");
const request = () => import("./client/request.ts");

/** What became of a pairing code, asked every second until a device approved it. */
export const watchPairing = (code: string): Stream.Stream<PairingStatus> =>
  Stream.fromEffectSchedule(
    // An answer that got lost is asked for again.
    attempt(async () => (await request()).ask(ReadPairing, { code })).pipe(
      Effect.orElseSucceed(() => undefined),
    ),
    Schedule.spaced("1 second"),
  ).pipe(
    Stream.filter(Predicate.isNotUndefined),
    Stream.takeUntil(({ status }) => status !== "pending"),
  );

/** A pairing code that waits for one of the user's devices. */
export const Pending = PairingStatus.members[1];
export type Pending = typeof Pending.Type;

export const UserAction = UiSchema.TaggedEnum({
  Rename: { username: Schema.String },
  Create: { username: Schema.String },
  /** Joins the user who approved this browser's code. */
  Join: { code: Schema.String },
  JoinWithPasskey: {},
  Approve: { pairing: Pending },
  /** Takes away a device's access, or drops one without any from the list. */
  RemoveDevice: { deviceId: Schema.String, isRevoked: Schema.Boolean },
  AddPasskey: {},
  DeletePasskey: { credentialId: Schema.String },
  LogOut: {},
  DeleteUser: {},
  ClearData: {},
});
export type UserAction = typeof UserAction.Type;

/** How an action can go, each the key of its words in `text/`. */
const OutcomeText = Schema.Literals([
  "renamed",
  "saved",
  "failedSave",
  "created",
  "existing",
  "createConflict",
  "createUnauthorized",
  "failedCreate",
  "connected",
  "failedAdopt",
  "failedPasskey",
  "deviceApproved",
  "inactiveCode",
  "codeExpired",
  "approveUnauthorized",
  "failedApprove",
  "deviceRevoked",
  "failedRevoke",
  "deviceForgotten",
  "failedForget",
  "passkeyAdded",
  "passkeyExists",
  "passkeyInvalid",
  "passkeyUnauthorized",
  "passkeyCanceled",
  "passkeyDeleted",
  "failedDeletePasskey",
  "loggedOut",
  "failedLogOut",
  "userDeleted",
  "deleteFailed",
  "deleteUnauthorized",
  "failedDelete",
  "cleared",
  "failedClear",
]);

export const Outcome = Schema.Struct({ isError: Schema.Boolean, text: OutcomeText });
export type Outcome = typeof Outcome.Type;

const done = (text: Outcome["text"]): Outcome => ({ isError: false, text });
const refused = (text: Outcome["text"]): Outcome => ({ isError: true, text });

/** What an action says when the server or the browser could not be asked. */
const failureOf = (action: UserAction): Outcome =>
  UserAction.match(action, {
    Rename: () => refused("failedSave"),
    Create: () => refused("failedCreate"),
    Join: () => refused("failedAdopt"),
    JoinWithPasskey: () => refused("failedPasskey"),
    Approve: () => refused("failedApprove"),
    RemoveDevice: ({ isRevoked }) => refused(isRevoked ? "failedForget" : "failedRevoke"),
    AddPasskey: () => refused("passkeyCanceled"),
    DeletePasskey: () => refused("failedDeletePasskey"),
    LogOut: () => refused("failedLogOut"),
    DeleteUser: () => refused("failedDelete"),
    ClearData: () => refused("failedClear"),
  });

const act = async (action: UserAction): Promise<Outcome> => {
  const client = await users();
  return UserAction.match(action, {
    Rename: async ({ username }) =>
      ({
        renamed: done("renamed"),
        saved: done("saved"),
        unauthorized: refused("failedSave"),
      })[await client.renameUser(username)],
    Create: async ({ username }) =>
      ({
        created: done("created"),
        existing: done("existing"),
        conflict: refused("createConflict"),
        unauthorized: refused("createUnauthorized"),
      })[await client.createUser(username)],
    Join: async ({ code }) => {
      await client.finishPairing(code);
      return done("connected");
    },
    JoinWithPasskey: async () => {
      await client.joinWithPasskey();
      return done("connected");
    },
    Approve: async ({ pairing }) =>
      ({
        approved: done("deviceApproved"),
        pending: refused("failedApprove"),
        missing: refused("inactiveCode"),
        expired: refused("codeExpired"),
        unauthorized: refused("approveUnauthorized"),
      })[await client.approvePairing(pairing)],
    RemoveDevice: async ({ deviceId, isRevoked }) => {
      await client.removeDevice(deviceId, isRevoked);
      return done(isRevoked ? "deviceForgotten" : "deviceRevoked");
    },
    AddPasskey: async () =>
      ({
        registered: done("passkeyAdded"),
        existing: refused("passkeyExists"),
        expired: refused("passkeyInvalid"),
        invalid: refused("passkeyInvalid"),
        unauthorized: refused("passkeyUnauthorized"),
      })[await client.addPasskey()],
    DeletePasskey: async ({ credentialId }) => {
      await client.deletePasskey(credentialId);
      return done("passkeyDeleted");
    },
    LogOut: async () => {
      await client.logOut();
      return done("loggedOut");
    },
    DeleteUser: async () =>
      ({
        deleted: done("userDeleted"),
        failed: refused("deleteFailed"),
        unauthorized: refused("deleteUnauthorized"),
      })[await client.deleteUser()],
    ClearData: async () => {
      await client.clearData();
      return done("cleared");
    },
  });
};

/** Changes the user or what may act as them. It always ends, with words for how it went. */
export class ActAsUser extends Command.Service<ActAsUser>()("keweke/ActAsUser", {
  args: { action: UserAction },
  success: Outcome,
}) {}

/** The user as the server knows them, and their passkeys when this device may see them. */
export class ReadAccount extends Command.Service<ReadAccount>()("keweke/ReadAccount", {
  args: { userId: Schema.String, deviceId: Schema.String },
  success: Schema.Struct({
    profile: Schema.NullOr(Schema.toType(userProfileSchema)),
    passkeys: Schema.NullOr(Schema.Array(Schema.toType(passkeyProfileSchema))),
  }),
  error: Failed,
}) {}

/** Makes the code another device approves, and gives it. */
export class StartPairing extends Command.Service<StartPairing>()("keweke/StartPairing", {
  args: {},
  success: Schema.String,
  error: Failed,
}) {}

/** What a code typed in an accepted device stands for. */
export class FindPairing extends Command.Service<FindPairing>()("keweke/FindPairing", {
  args: { code: Schema.String },
  success: PairingStatus,
  error: Failed,
}) {}

/** Keeps the language picked here, and loads the page in it. */
export class SaveLanguage extends Command.Service<SaveLanguage>()("keweke/SaveLanguage", {
  args: { locale: Locale },
  success: Schema.Void,
}) {}

export const userLayer = Layer.mergeAll(
  SaveLanguage.toLayer(({ locale }) =>
    Effect.sync(() => {
      writePreference(preferenceCookies.language, locale);
      window.location.reload();
    }),
  ),
  ActAsUser.toLayer(({ action }) =>
    attempt(() => act(action)).pipe(Effect.orElseSucceed(() => failureOf(action))),
  ),
  ReadAccount.toLayer(({ userId, deviceId }) =>
    attempt(async () => {
      const { readProfile, readPasskeys } = await users();
      const profile = await readProfile(userId);
      const isAccepted = profile?.devices.some(
        (device) => device.deviceId === deviceId && device.revokedAt === null,
      );
      return { profile, passkeys: isAccepted === true ? await readPasskeys() : null };
    }),
  ),
  StartPairing.toLayer(() => attempt(async () => (await users()).startPairing())),
  FindPairing.toLayer(({ code }) =>
    attempt(async () => (await request()).ask(ReadPairing, { code })),
  ),
);
