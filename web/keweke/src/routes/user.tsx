import { cardMeta } from "@jfa.dev/common/site-head";
import { createFileRoute } from "@tanstack/react-router";

import { routeCards } from "@/app/lib/route-cards";
import { UserSettingsPage } from "@/features/auth/components/user-settings-page";

const { title, description, path } = routeCards.user;

export const Route = createFileRoute("/user")({
  head: () => ({
    meta: [
      { title: `${title} - KEWEKE` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} - KEWEKE` },
      { property: "og:description", content: description },
      { name: "twitter:title", content: `${title} - KEWEKE` },
      { name: "twitter:description", content: description },
      ...cardMeta(path),
    ],
  }),
  component: UserSettingsPage,
});
