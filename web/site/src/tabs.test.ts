import { describe, expect, test } from "bun:test";

import { Option } from "effect";

import { SiteRoute, hrefOf } from "./routes.ts";
import {
  activeTab,
  close,
  current,
  initial,
  open,
  rewrite,
  seenIn,
  select,
  tabsOf,
} from "./tabs.ts";

const services = (q?: string) => SiteRoute.Services({ search: { q } });

/** Services in the first tab, and Home open in a second one, on screen. */
const twoTabs = () => {
  const first = initial(services("s3"), 0);
  const { set } = open(first, SiteRoute.Home(), true);
  return { set, hidden: activeTab(first).id, shown: activeTab(set).id };
};

describe("seenIn", () => {
  test("mounts a hidden tab only once it has been shown, and drops a closed one", () => {
    const { set, hidden, shown } = twoTabs();
    expect(seenIn(set, [])).toEqual([shown]);

    const [group] = set.groups;
    const back = select(set, group.id).set;
    expect(seenIn(back, [shown])).toEqual([hidden, shown]);
    expect(seenIn(close(back, shown).set, [hidden, shown])).toEqual([hidden]);
  });
});

describe("rewrite", () => {
  const routesOf = (set: ReturnType<typeof twoTabs>["set"]) =>
    set.groups.flatMap(tabsOf).map((tab) => hrefOf(current(tab)));

  test("changes the focused tab's address in place", () => {
    const { set, hidden } = twoTabs();
    const focused = select(set, set.groups[0].id).set;
    const next = rewrite(focused, hidden, services("ec2"));
    expect(routesOf(next.set)).toEqual(["/hyperscaler-services?q=ec2", "/"]);
    expect(Option.getOrNull(next.url)).toEqual(services("ec2"));
    expect(next.push).toBeUndefined();
  });

  test("leaves the address alone for a tab without the focus", () => {
    const { set, hidden } = twoTabs();
    const next = rewrite(set, hidden, services("ec2"));
    expect(routesOf(next.set)).toEqual(["/hyperscaler-services?q=ec2", "/"]);
    expect(Option.isNone(next.url)).toBe(true);
  });
});
