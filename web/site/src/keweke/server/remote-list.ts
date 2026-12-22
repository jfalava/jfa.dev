import type { ListIdentity } from "@jfa.dev/common/identities";
import type { ListItemHistoryPage, ListSnapshot } from "@jfa.dev/common/lists";

/** Published lists as the browser reads them: under their address, with each user's name of today. */

export const directoryOf = (env: Cloudflare.Env) => env.KEWEKE_ALIASES.getByName("directory");

type Actor = ListIdentity | null;

/** Replaces the names stored with the changes by the names their users have now. */
const renamer = async (env: Cloudflare.Env, actors: ReadonlyArray<Actor>) => {
  const ids = [...new Set(actors.flatMap((actor) => (actor === null ? [] : [actor.id])))];
  const names = new Map(
    await Promise.all(
      ids.map(
        async (id) =>
          [id, (await env.KEWEKE_USERS.getByName(id).getProfile(id))?.username] as const,
      ),
    ),
  );
  return (actor: Actor): Actor =>
    actor && { ...actor, username: names.get(actor.id) ?? actor.username };
};

export const withNames = async (
  env: Cloudflare.Env,
  snapshot: ListSnapshot,
): Promise<ListSnapshot> => {
  const rename = await renamer(env, [
    ...snapshot.items.flatMap(({ createdBy, updatedBy }) => [createdBy, updatedBy]),
    ...snapshot.deletedItems.flatMap(({ createdBy, updatedBy, deletedBy }) => [
      createdBy,
      updatedBy,
      deletedBy,
    ]),
  ]);
  return {
    ...snapshot,
    items: snapshot.items.map((item) => ({
      ...item,
      createdBy: rename(item.createdBy),
      updatedBy: rename(item.updatedBy),
    })),
    deletedItems: snapshot.deletedItems.map((item) => ({
      ...item,
      createdBy: rename(item.createdBy),
      updatedBy: rename(item.updatedBy),
      deletedBy: rename(item.deletedBy),
    })),
  };
};

export const withHistoryNames = async (
  env: Cloudflare.Env,
  page: ListItemHistoryPage,
): Promise<ListItemHistoryPage> => {
  const rename = await renamer(
    env,
    page.events.map(({ actor }) => actor),
  );
  return {
    ...page,
    events: page.events.map((event) => ({ ...event, actor: rename(event.actor) })),
  };
};

export const readList = async (env: Cloudflare.Env, id: string): Promise<ListSnapshot | null> => {
  const [snapshot, alias] = await Promise.all([
    env.KEWEKE_LISTS.getByName(id).getSnapshot(id),
    directoryOf(env).getAlias(id),
  ]);
  return snapshot && withNames(env, { ...snapshot, alias: alias ?? snapshot.alias });
};
