import Cookies from "js-cookie";

export const preferenceCookies = { language: "jfa-language" } as const;

export type PreferenceCookieName = (typeof preferenceCookies)[keyof typeof preferenceCookies];

/** Saves a preference for a year, for every page of the site. */
export function writePreference(name: PreferenceCookieName, value: string): void {
  Cookies.set(name, value, {
    expires: 365,
    path: "/",
    sameSite: "lax",
    secure: globalThis.location.protocol === "https:",
  });
}
