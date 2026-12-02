import { cardMeta } from "@jfa.dev/common/site-head";
import { createFileRoute } from "@tanstack/react-router";

import { DocsRouteView, loadDocs } from "@/components/docs-page";

export const Route = createFileRoute("/$")({
  component: RouteComponent,
  loader: async ({ params }) => {
    // TanStack Router exposes catch-all params as `_splat`
    const slugs = params._splat?.split("/") ?? [];
    return loadDocs(slugs);
  },
  // Each page's own title, description and share card, over the docs root's.
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {};
    }
    const title = `${loaderData.title} - DOCS by JFA`;
    const { description } = loaderData;
    return {
      meta: [
        { title },
        { property: "og:title", content: title },
        { name: "twitter:title", content: title },
        ...(description
          ? [
              { name: "description", content: description },
              { property: "og:description", content: description },
              { name: "twitter:description", content: description },
            ]
          : []),
        ...cardMeta(loaderData.url),
      ],
    };
  },
});

function RouteComponent() {
  return <DocsRouteView data={Route.useLoaderData()} />;
}
