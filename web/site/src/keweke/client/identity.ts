import {
  exportPublicKey,
  generateEd25519KeyPair,
  publicKeyFingerprint,
  signPayload,
} from "@jfa.dev/common/crypto";
import type { IdentityAuth, UserProfile } from "@jfa.dev/common/identities";

import { database } from "./storage.ts";
import type { SavedIdentity } from "./storage.ts";

/** This browser's user and device keys, and what it signs with them. */

const createIdentity = async (): Promise<SavedIdentity> => {
  const [user, device] = await Promise.all([generateEd25519KeyPair(), generateEd25519KeyPair()]);
  const [userPublicKey, devicePublicKey] = await Promise.all([
    exportPublicKey(user.publicKey),
    exportPublicKey(device.publicKey),
  ]);
  return {
    key: "current",
    userId: await publicKeyFingerprint(userPublicKey),
    userPublicKey,
    deviceId: await publicKeyFingerprint(devicePublicKey),
    devicePublicKey,
    devicePrivateKey: device.privateKey,
    username: null,
    isRemote: false,
  };
};

/** This browser's identity, made on its first visit. */
export const ensureIdentity = async (): Promise<SavedIdentity> => {
  const saved = await database.identity.get("current");
  if (saved !== undefined) {
    return saved;
  }
  const created = await createIdentity();
  // Another tab may have made one meanwhile, and signed with it.
  return database.transaction("rw", database.identity, async () => {
    const other = await database.identity.get("current");
    if (other !== undefined) {
      return other;
    }
    await database.identity.put(created);
    return created;
  });
};

export const updateIdentity = async (
  change: Partial<Pick<SavedIdentity, "username" | "isRemote">>,
): Promise<void> => {
  await database.identity.update("current", change);
};

/** This browser now acts as `profile`'s user, who accepted its device. */
export const adoptUser = async (profile: UserProfile): Promise<void> => {
  await database.identity.update("current", {
    userId: profile.userId,
    userPublicKey: profile.userPublicKey,
    username: profile.username,
    isRemote: true,
  });
};

/** Signs what `payload` makes of this browser's user and device. */
export const authorize = async (
  { userId, deviceId, devicePrivateKey }: SavedIdentity,
  payload: (signer: Readonly<{ userId: string; deviceId: string }>) => string,
): Promise<IdentityAuth> => ({
  userId,
  deviceId,
  signature: await signPayload(devicePrivateKey, payload({ userId, deviceId })),
});
