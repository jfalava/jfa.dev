/**
 * Keweke can be installed as an app of its own (public/keweke/manifest.json). Its window shows
 * Keweke alone, without the site's sidebar and tabs. The page's head decides that before the
 * first paint, by where the app starts: the site's own app starts at `/`.
 */

/** Marks the page of the installed app, for styles.css and for `isInstalled`. */
export const installedScript = `if(matchMedia("(display-mode: standalone)").matches&&/^\\/keweke(\\/|$)/.test(location.pathname))document.documentElement.dataset.app="keweke"`;

export const isInstalled = (): boolean => document.documentElement.dataset["app"] === "keweke";
