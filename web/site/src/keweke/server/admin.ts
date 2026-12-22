import { verifyLiveAccessAssertion } from "./access-jwt.ts";
import { directoryOf } from "./remote-list.ts";

/** What Keweke's admin page may see and delete. Cloudflare Access lets only the owner in. */

/** Whether Access let this request in. Without its settings, as in a local Worker, no one is. */
export const isAdmin = async (request: Request, env: Cloudflare.Env): Promise<boolean> => {
  const teamDomain = env.KEWEKE_ACCESS_TEAM_DOMAIN;
  const aud = env.KEWEKE_ACCESS_ADMIN_AUD;
  const assertion = request.headers.get("cf-access-jwt-assertion");
  if (!teamDomain || !aud || assertion === null) {
    return false;
  }
  try {
    return await verifyLiveAccessAssertion(assertion, { teamDomain, aud });
  } catch (error) {
    // oxlint-disable-next-line eslint/no-console -- Workers Logs collects console output; this says why the owner was kept out.
    console.error("Access could not be asked for its keys", error);
    return false;
  }
};

export type AdminUser = Readonly<{
  userId: string;
  username: string;
  /** When their first device was approved. */
  createdAt: string;
  devices: number;
  activeDevices: number;
}>;

const readUsers = async (env: Cloudflare.Env): Promise<ReadonlyArray<AdminUser>> => {
  const ids = await directoryOf(env).listUserIds();
  const profiles = await Promise.all(
    ids.map((userId) => env.KEWEKE_USERS.getByName(userId).getProfile(userId)),
  );
  return profiles
    .flatMap((profile) => {
      const [first] = (profile?.devices ?? [])
        .map(({ approvedAt }) => approvedAt)
        .toSorted((left, right) => left.localeCompare(right));
      return profile === null || first === undefined
        ? []
        : [
            {
              userId: profile.userId,
              username: profile.username,
              createdAt: first,
              devices: profile.devices.length,
              activeDevices: profile.devices.filter(({ revokedAt }) => revokedAt === null).length,
            },
          ];
    })
    .toSorted((left, right) => left.createdAt.localeCompare(right.createdAt));
};

const readLists = async (env: Cloudflare.Env) => {
  const ids = await directoryOf(env).listListIds();
  const summaries = await Promise.all(
    ids.map((listId) => env.KEWEKE_LISTS.getByName(listId).getAdminSummary(listId)),
  );
  return summaries
    .filter((summary) => summary !== null)
    .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

export const readOverview = async (env: Cloudflare.Env) => {
  const [users, lists] = await Promise.all([readUsers(env), readLists(env)]);
  return { users, lists };
};
export type Overview = Awaited<ReturnType<typeof readOverview>>;

/** Deletes a user with the lists they published, or one list, and says whether it is gone. */
export const deleteAsAdmin = async (
  env: Cloudflare.Env,
  kind: "user" | "list",
  id: string,
): Promise<boolean> => {
  if (kind === "user") {
    return (await env.KEWEKE_USERS.getByName(id).deleteAccountAsAdmin(id)).status === "deleted";
  }
  const { status } = await env.KEWEKE_LISTS.getByName(id).deleteAsAdmin(id);
  if (status === "deleted") {
    const users = await directoryOf(env).listUserIds();
    await Promise.all(users.map((user) => env.KEWEKE_USERS.getByName(user).removeListAsAdmin(id)));
  }
  return status === "deleted";
};
