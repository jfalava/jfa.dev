import {
  base64UrlDecode,
  passkeyAdoptionFinishSigningPayload,
  passkeyRegistrationFinishSigningPayload,
  passkeyRegistrationStartSigningPayload,
  verifyPayload,
} from "@jfa.dev/common/crypto";
import { identityIdSchema, passkeyCredentialSchema } from "@jfa.dev/common/identities";
import { server } from "@passwordless-id/webauthn";
import { Option, Schema } from "effect";

import type * as Api from "../api.ts";

/**
 * Passkeys. One is added by an accepted device, and later lets a new browser join its user
 * without a pairing code. Each ceremony has its own Durable Object, which holds its challenge
 * for five minutes and gives it up once.
 */

/** What the authenticator signed for: this site alone. */
const partyOf = (request: Request) => {
  const { origin, hostname } = new URL(request.url);
  return { origin, domain: hostname };
};

const sessionOf = (env: Cloudflare.Env, id: string) => env.KEWEKE_PASSKEY_SESSIONS.getByName(id);

const decodeCredential = Schema.decodeUnknownOption(passkeyCredentialSchema);

export const startPasskey = async (
  { auth }: typeof Api.StartPasskey.input.Type,
  env: Cloudflare.Env,
): Promise<typeof Api.StartPasskey.output.Type> => {
  const { userId, deviceId } = auth;
  const authorized = await env.KEWEKE_USERS.getByName(userId).authorizeMutation({
    auth,
    payload: passkeyRegistrationStartSigningPayload({ userId, deviceId }),
  });
  if (authorized === null) {
    return { status: "unauthorized" };
  }
  const sessionId = crypto.randomUUID();
  const { challenge } = await sessionOf(env, sessionId).startRegistration({
    userId,
    deviceId,
    devicePublicKey: authorized.devicePublicKey,
  });
  return { status: "ready", sessionId, challenge, userId, username: authorized.username };
};

export const finishPasskey = async (
  { sessionId, auth, registration }: typeof Api.FinishPasskey.input.Type,
  env: Cloudflare.Env,
  request: Request,
): Promise<typeof Api.FinishPasskey.output.Type> => {
  const session = await sessionOf(env, sessionId).getSession();
  if (session === null || session.flow !== "registration") {
    return { status: "expired" };
  }
  const { userId, deviceId } = session;
  if (userId !== auth.userId || deviceId !== auth.deviceId) {
    return { status: "unauthorized" };
  }
  const user = env.KEWEKE_USERS.getByName(userId);
  const authorized = await user.authorizeMutation({
    auth,
    payload: passkeyRegistrationFinishSigningPayload({
      sessionId,
      userId,
      deviceId,
      credentialId: registration.id,
    }),
  });
  if (authorized === null || authorized.devicePublicKey !== session.devicePublicKey) {
    return { status: "unauthorized" };
  }

  const verified = await server
    .verifyRegistration(
      {
        ...registration,
        authenticatorAttachment: registration.authenticatorAttachment ?? undefined,
        response: {
          ...registration.response,
          transports: [...registration.response.transports],
        },
      },
      { challenge: session.challenge, ...partyOf(request), userVerified: true },
    )
    .catch(() => undefined);
  if (verified === undefined || verified.user.id !== userId || registration.user.id !== userId) {
    return { status: "invalid" };
  }
  const credential = decodeCredential({
    ...verified.credential,
    counter: verified.authenticator.counter,
    synced: verified.synced,
  });
  if (Option.isNone(credential)) {
    return { status: "invalid" };
  }
  if (!(await sessionOf(env, sessionId).finish())) {
    return { status: "expired" };
  }
  const { status } = await user.registerPasskey({ userId, credential: credential.value });
  return { status };
};

export const startAdoption = async (
  target: typeof Api.StartAdoption.input.Type,
  env: Cloudflare.Env,
): Promise<typeof Api.StartAdoption.output.Type> => {
  const sessionId = crypto.randomUUID();
  const { challenge } = await sessionOf(env, sessionId).startAdoption(target);
  return { sessionId, challenge };
};

/** The user a passkey was made for, which the authenticator hands back. */
const userOfHandle = (handle: string | undefined) => {
  try {
    return Schema.decodeOption(identityIdSchema)(
      new TextDecoder().decode(base64UrlDecode(handle ?? "")),
    );
  } catch {
    return Option.none();
  }
};

export const finishAdoption = async (
  { sessionId, authentication, deviceSignature }: typeof Api.FinishAdoption.input.Type,
  env: Cloudflare.Env,
  request: Request,
): Promise<typeof Api.FinishAdoption.output.Type> => {
  const session = await sessionOf(env, sessionId).getSession();
  if (session === null || session.flow !== "adoption") {
    return { status: "expired" };
  }
  const found = userOfHandle(authentication.response.userHandle);
  if (Option.isNone(found)) {
    return { status: "invalid" };
  }
  const userId = found.value;
  const { targetDeviceId, targetDevicePublicKey } = session;
  const isDevice = await verifyPayload(
    targetDevicePublicKey,
    deviceSignature,
    passkeyAdoptionFinishSigningPayload({
      sessionId,
      targetDeviceId,
      credentialId: authentication.id,
    }),
  );
  const user = env.KEWEKE_USERS.getByName(userId);
  const credential = isDevice
    ? await user.getPasskeyCredential({ userId, credentialId: authentication.id })
    : null;
  if (credential === null) {
    return { status: "unauthorized" };
  }

  const verified = await server
    .verifyAuthentication(
      {
        ...authentication,
        authenticatorAttachment: authentication.authenticatorAttachment ?? undefined,
      },
      {
        id: credential.id,
        publicKey: credential.publicKey,
        algorithm: credential.algorithm,
        transports: [...credential.transports],
      },
      {
        challenge: session.challenge,
        ...partyOf(request),
        userVerified: true,
        // A synced passkey is on several devices, whose counters do not agree.
        ...(!credential.synced && credential.counter > 0 && { counter: credential.counter }),
      },
    )
    .catch(() => undefined);
  if (
    verified === undefined ||
    verified.credentialId !== credential.id ||
    verified.userId !== authentication.response.userHandle
  ) {
    return { status: "invalid" };
  }
  if (!(await sessionOf(env, sessionId).finish())) {
    return { status: "expired" };
  }
  const result = await user.approveDeviceByPasskey({
    userId,
    targetDeviceId,
    targetDevicePublicKey,
    credentialId: credential.id,
    counter: verified.counter,
  });
  return result.status === "approved"
    ? { status: "adopted", profile: result.profile }
    : { status: "unauthorized" };
};
