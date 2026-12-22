import { isListAlias } from "@jfa.dev/common/aliases";
import type { ListIdentity } from "@jfa.dev/common/identities";
import { listIdSchema } from "@jfa.dev/common/lists";
import type { ListItemHistoryPage, ListSnapshot } from "@jfa.dev/common/lists";
import { Schema } from "effect";

import type { SharedList } from "../../share.ts";
import { isListAddress, normalizeListAddress } from "../rules/list-id.ts";
import { texts } from "../text/index.ts";
import type { Locale } from "../text/locale.ts";

/** Published lists as the browser reads them: under their address, with each user's name of today. */

export const directoryOf = (env: Cloudflare.Env) => env.KEWEKE_ALIASES.getByName("directory");

/** The id of the list an address names: the id itself, or the one its alias stands for. */
export const listIdOf = async (env: Cloudflare.Env, address: string): Promise<string | null> => {
  const id = isListAlias(address) ? await directoryOf(env).getListId(address) : address;
  return id !== null && Schema.is(listIdSchema)(id) ? id : null;
};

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

/** What a published list's link shows in a preview: its title, and how far along it is. */
export const readSharedList = async (
  env: Cloudflare.Env,
  address: string,
  locale: Locale,
): Promise<SharedList | null> => {
  const id = isListAddress(address) ? await listIdOf(env, normalizeListAddress(address)) : null;
  const snapshot = id === null ? null : await env.KEWEKE_LISTS.getByName(id).getSnapshot(id);
  if (snapshot === null) {
    return null;
  }
  const { common, list } = texts[locale];
  const { title, items } = snapshot;
  return {
    address,
    title,
    description:
      items.length === 0
        ? list.noItems
        : `${common.items(items.length)} · ${common.done(items.filter(({ checked }) => checked).length)}`,
  };
};
