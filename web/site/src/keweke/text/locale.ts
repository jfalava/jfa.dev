import { preferenceCookies } from "@jfa.dev/common/preferences";
import { Schema } from "effect";

/** Keweke's languages. The rest of the site is in English. */

export const Locale = Schema.Literals(["en-US", "es-ES", "ca-ES"]);
export type Locale = typeof Locale.Type;

/** Each language named in itself, for the picker. */
export const localeNames: Record<Locale, string> = {
  "en-US": "English",
  "es-ES": "Español",
  "ca-ES": "Català",
};

/** A tag's language, whatever its region: `es-MX` reads Spanish. */
const matchLanguage = (tag: string): Locale | undefined => {
  const language = tag.trim().split(/[-_]/)[0]?.toLowerCase();
  return Locale.literals.find((locale) => locale.split("-")[0] === language);
};

const savedLanguage = (cookies: string): Locale | undefined => {
  const prefix = `${preferenceCookies.language}=`;
  const saved = cookies.split("; ").find((cookie) => cookie.startsWith(prefix));
  return saved === undefined ? undefined : matchLanguage(saved.slice(prefix.length));
};

/** The language the visitor saved, else the first their browser asks for that Keweke has. */
export const negotiateLocale = (cookies: string, acceptLanguage: string): Locale => {
  const accepted = acceptLanguage
    .split(",")
    .map((entry) => {
      const [tag = "", ...params] = entry.split(";");
      const quality = params.map((param) => param.trim()).find((param) => param.startsWith("q="));
      return { tag, quality: quality === undefined ? 1 : Number(quality.slice(2)) };
    })
    .filter(({ quality }) => quality > 0)
    .toSorted((left, right) => right.quality - left.quality)
    .map(({ tag }) => matchLanguage(tag));
  return savedLanguage(cookies) ?? accepted.find((locale) => locale !== undefined) ?? "en-US";
};
