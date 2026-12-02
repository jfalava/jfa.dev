/**
 * Share cards for KEWEKE's routes besides home, whose card is the app's own.
 * `vite.config.ts` hands them to `siteMeta({ cards })`, which draws them at
 * build time, and each route points its og:image at its card with
 * `cardMeta(path)`. Every list shares the list card: drawing one per list
 * would mean rendering on request.
 */
export const routeCards = {
  user: {
    path: "/user",
    title: "User settings",
    description: "Your KEWEKE username and the devices paired to it.",
  },
  list: {
    path: "/list",
    title: "Shopping list",
    description: "A KEWEKE list that friends add to and tick off together, live.",
  },
};
