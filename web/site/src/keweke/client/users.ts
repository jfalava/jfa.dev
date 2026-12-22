import {
  base64UrlDecode,
  deviceForgetSigningPayload,
  deviceRevocationSigningPayload,
  generatePairingCode,
  pairingApprovalSigningPayload,
  passkeyAdoptionFinishSigningPayload,
  passkeyDeleteSigningPayload,
  passkeyListSigningPayload,
  passkeyRegistrationFinishSigningPayload,
  passkeyRegistrationStartSigningPayload,
  signPayload,
  userCreateSigningPayload,
  userDeleteSigningPayload,
  userRenameSigningPayload,
} from "@jfa.dev/common/crypto";
import { passkeyAuthenticationSchema, passkeyRegistrationSchema } from "@jfa.dev/common/identities";
import type { UserProfile } from "@jfa.dev/common/identities";
import { client } from "@passwordless-id/webauthn";
import { Schema } from "effect";

import * as Api from "../api.ts";
import type { PairingStatus } from "../api.ts";

import { adoptUser, authorize, ensureIdentity, updateIdentity } from "./identity.ts";
import { syncLists } from "./lists.ts";
import { ask } from "./request.ts";
import { database } from "./storage.ts";

/** The work on this browser's user: their name, their account, their devices and passkeys. */

export const readProfile = async (userId: string): Promise<UserProfile | null> => {
  const profile = await ask(Api.ReadUser, { userId });
  if (profile !== null) {
    // Another device may have changed the name.
    await updateIdentity({ username: profile.username });
  }
  return profile;
};

/** Names this browser's user, on the server too when it knows them. */
export const renameUser = async (
  username: string,
): Promise<"renamed" | "saved" | "unauthorized"> => {
  const identity = await ensureIdentity();
  if (identity.isRemote) {
    const auth = await authorize(identity, (signer) =>
      userRenameSigningPayload({ ...signer, username }),
    );
    const { status } = await ask(Api.RenameUser, { auth, username });
    if (status === "unauthorized") {
      return status;
    }
  }
  await updateIdentity({ username });
  return identity.isRemote ? "renamed" : "saved";
};

export const createUser = async (username: string) => {
  const identity = await ensureIdentity();
  const { userPublicKey, devicePublicKey } = identity;
  const auth = await authorize(identity, (signer) =>
    userCreateSigningPayload({ ...signer, userPublicKey, devicePublicKey, username }),
  );
  const result = await ask(Api.CreateUser, {
    auth: { ...auth, userPublicKey, devicePublicKey, username },
  });
  if ("profile" in result) {
    await updateIdentity({ username: result.profile.username, isRemote: true });
  }
  return result.status;
};

// DEVICES

/** Asks for this browser to join a user, and gives the code one of their devices approves. */
export const startPairing = async (): Promise<string> => {
  const { deviceId, devicePublicKey } = await ensureIdentity();
  const code = await generatePairingCode();
  await ask(Api.StartPairing, {
    code,
    targetDeviceId: deviceId,
    targetDevicePublicKey: devicePublicKey,
  });
  return code;
};

const join = async (profile: UserProfile): Promise<void> => {
  await adoptUser(profile);
  // The lists page asks again every minute.
  await syncLists().catch(() => undefined);
};

/** Joins the user who approved this browser's code. */
export const finishPairing = async (code: string): Promise<void> => {
  const pairing = await ask(Api.ReadPairing, { code });
  const { deviceId } = await ensureIdentity();
  if (pairing.status !== "approved" || pairing.targetDeviceId !== deviceId) {
    throw new Error("No one approved this browser");
  }
  await join(pairing.profile);
};

export const approvePairing = async (
  pairing: Extract<PairingStatus, { status: "pending" }>,
): Promise<PairingStatus["status"] | "unauthorized"> => {
  const { code, targetDeviceId, targetDevicePublicKey } = pairing;
  const target = { code, targetDeviceId, targetDevicePublicKey };
  const auth = await authorize(await ensureIdentity(), ({ userId, deviceId }) =>
    pairingApprovalSigningPayload({ ...target, userId, approverDeviceId: deviceId }),
  );
  return (await ask(Api.ApprovePairing, { ...target, auth })).status;
};

/** Takes away a device's access, or drops a device without any from the list. */
export const removeDevice = async (targetDeviceId: string, isRevoked: boolean): Promise<void> => {
  const payload = isRevoked ? deviceForgetSigningPayload : deviceRevocationSigningPayload;
  const auth = await authorize(await ensureIdentity(), ({ userId, deviceId }) =>
    payload({ userId, approverDeviceId: deviceId, targetDeviceId }),
  );
  const contract = isRevoked ? Api.ForgetDevice : Api.RevokeDevice;
  const { status } = await ask(contract, { auth, targetDeviceId });
  if (status !== "ok") {
    throw new Error("The server refused to remove the device");
  }
};

// PASSKEYS

export const readPasskeys = async () => {
  const auth = await authorize(await ensureIdentity(), passkeyListSigningPayload);
  const result = await ask(Api.ReadPasskeys, { auth });
  if (result.status !== "ok") {
    throw new Error("The server refused to list the passkeys");
  }
  return result.passkeys;
};

export const addPasskey = async () => {
  const identity = await ensureIdentity();
  const start = await ask(Api.StartPasskey, {
    auth: await authorize(identity, passkeyRegistrationStartSigningPayload),
  });
  if (start.status !== "ready") {
    return start.status;
  }
  const { sessionId, challenge, userId, username } = start;
  // An authenticator would put a second passkey in the first one's place, and leave that one
  // listed here for nothing.
  const known = await readPasskeys();
  let registered: unknown;
  try {
    registered = await client.register({
      challenge,
      user: { id: userId, name: username, displayName: username },
      attestation: false,
      discoverable: "required",
      userVerification: "required",
      customProperties: {
        excludeCredentials: known.map(({ id }) => ({
          type: "public-key",
          // The library's own example gives the text, which a browser refuses.
          id: base64UrlDecode(id),
        })),
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "InvalidStateError") {
      return "existing";
    }
    throw error;
  }
  const registration = Schema.decodeUnknownSync(passkeyRegistrationSchema)(registered);
  const auth = await authorize(identity, (signer) =>
    passkeyRegistrationFinishSigningPayload({
      sessionId,
      ...signer,
      credentialId: registration.id,
    }),
  );
  return (await ask(Api.FinishPasskey, { sessionId, auth, registration })).status;
};

/** Joins the user whose passkey the visitor holds. */
export const joinWithPasskey = async (): Promise<void> => {
  const { deviceId, devicePublicKey, devicePrivateKey } = await ensureIdentity();
  const { sessionId, challenge } = await ask(Api.StartAdoption, {
    targetDeviceId: deviceId,
    targetDevicePublicKey: devicePublicKey,
  });
  const authentication = Schema.decodeUnknownSync(passkeyAuthenticationSchema)(
    await client.authenticate({ challenge, allowCredentials: [], userVerification: "required" }),
  );
  const deviceSignature = await signPayload(
    devicePrivateKey,
    passkeyAdoptionFinishSigningPayload({
      sessionId,
      targetDeviceId: deviceId,
      credentialId: authentication.id,
    }),
  );
  const result = await ask(Api.FinishAdoption, { sessionId, authentication, deviceSignature });
  if (result.status !== "adopted") {
    throw new Error(`The passkey did not connect this browser: ${result.status}`);
  }
  await join(result.profile);
};

export const deletePasskey = async (credentialId: string): Promise<void> => {
  const auth = await authorize(await ensureIdentity(), (signer) =>
    passkeyDeleteSigningPayload({ ...signer, credentialId }),
  );
  const { status } = await ask(Api.DeletePasskey, { auth, credentialId });
  if (status !== "ok") {
    throw new Error("The server refused to delete the passkey");
  }
};

// LEAVING

/** Forgets who this browser is. The lists stay, and a new identity is made when one is needed. */
export const logOut = async (): Promise<void> => {
  await database.identity.clear();
  await ensureIdentity();
};

/** Deletes the user and the lists they published, everywhere. */
export const deleteUser = async (): Promise<"deleted" | "failed" | "unauthorized"> => {
  const auth = await authorize(await ensureIdentity(), userDeleteSigningPayload);
  const { status } = await ask(Api.DeleteUser, { auth });
  if (status === "deleted") {
    await database.lists.filter(({ role }) => role !== "local").delete();
    await logOut();
  }
  return status;
};

/** Removes everything Keweke keeps in this browser. */
export const clearData = async (): Promise<void> => {
  await database.lists.clear();
  await logOut();
};
