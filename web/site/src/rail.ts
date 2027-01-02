/**
 * Whether the sidebar is collapsed to its rail, as it is once the visitor collapses it. It starts
 * open, as on the Branding site. A cookie, not localStorage, so the Worker renders the page at
 * the width it keeps.
 */

const NAME = "site-rail";
const YEAR = 60 * 60 * 24 * 365;

export const readRail = (cookies: string): boolean =>
  cookies.split("; ").includes(`${NAME}=collapsed`);

export const railCookie = (isCollapsed: boolean): string =>
  `${NAME}=${isCollapsed ? "collapsed" : "expanded"}; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
