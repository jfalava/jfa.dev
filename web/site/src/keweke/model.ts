import { usernameSchema } from "@jfa.dev/common/identities";
import { listSnapshotSchema } from "@jfa.dev/common/lists";
import { Schema } from "effect";

/** What Keweke's pages show, as this browser's storage (client/storage.ts) gives it. */

export const SavedList = Schema.Struct({
  id: Schema.String,
  /** `local` lives in this browser alone. A published list is its user's own, or shared. */
  role: Schema.Literals(["local", "owner", "collaborator"]),
  snapshot: Schema.toType(listSnapshotSchema),
});
export type SavedList = typeof SavedList.Type;

/** This browser's user, without its keys. */
export const Person = Schema.Struct({
  userId: Schema.String,
  deviceId: Schema.String,
  username: Schema.NullOr(Schema.String),
  /** Whether Keweke's server knows the user, so this browser may change published lists. */
  isRemote: Schema.Boolean,
});
export type Person = typeof Person.Type;

/** A published list's live connection. `gone`: the list was deleted, here too. */
export const LiveStatus = Schema.Literals(["connecting", "connected", "dropped", "gone"]);
export type LiveStatus = typeof LiveStatus.Type;

export const ChangeResult = Schema.Literals(["ok", "conflict", "missing", "unauthorized"]);
export type ChangeResult = typeof ChangeResult.Type;

export const PublishResult = Schema.Literals([
  "ok",
  "missing",
  "unauthorized",
  "conflict",
  "alias-conflict",
]);
export type PublishResult = typeof PublishResult.Type;

/** A list's address: its alias reads better than its id. */
export const addressOf = ({ id, snapshot }: SavedList): string => snapshot.alias ?? id;

/** A typed name as the server takes it, or `undefined` when it refuses it. */
export const usernameOf = (text: string): string | undefined => {
  const name = text.trim();
  return Schema.is(usernameSchema)(name) ? name : undefined;
};
