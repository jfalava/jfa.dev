import { Schema } from "effect";

import { ServiceProvider } from "./catalog.ts";

/**
 * The order the visitor put the providers' columns in, the catalog's until they move one. A
 * cookie, not localStorage, so the Worker renders the table in the order it keeps.
 */

const NAME = "site-providers";
const YEAR = 60 * 60 * 24 * 365;

const isProvider = Schema.is(ServiceProvider);

/** Every provider once: a saved name that is not one is dropped, and one not saved goes last. */
export const readProviderOrder = (cookies: string): ReadonlyArray<ServiceProvider> => {
  const saved = cookies.split("; ").find((cookie) => cookie.startsWith(`${NAME}=`)) ?? "";
  const providers = saved.slice(NAME.length + 1).split(".");
  return [...new Set([...providers.filter(isProvider), ...ServiceProvider.literals])];
};

export const providerOrderCookie = (order: ReadonlyArray<ServiceProvider>): string =>
  `${NAME}=${order.join(".")}; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
