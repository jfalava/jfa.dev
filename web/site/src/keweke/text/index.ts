import { ca } from "./ca.ts";
import { en } from "./en.ts";
import { es } from "./es.ts";
import type { Locale } from "./locale.ts";

/** Keweke's words. Its pages load them; the shell only knows the languages (locale.ts). */

export type Text = typeof en;

export const texts: Record<Locale, Text> = { "en-US": en, "es-ES": es, "ca-ES": ca };
