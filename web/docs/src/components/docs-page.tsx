import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type * as PageTree from "fumadocs-core/page-tree";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import { Sidebar, SidebarTrigger, useSidebar } from "fumadocs-ui/layouts/docs/slots/sidebar";
import { getLayoutTabs } from "fumadocs-ui/layouts/shared";
import type { LayoutTab } from "fumadocs-ui/layouts/shared";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

import { useMDXComponents } from "@/components/mdx";
import { docs, source } from "@/lib/source";

const docsServerLoader = createServerFn({
  method: "GET",
})
  .validator((slugs: Array<string>) => slugs)
  .handler(async ({ data: slugs }) => {
    const page = source.getPage(slugs);
    if (!page) {
      // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router handles a thrown notFound() as a 404
      throw notFound();
    }

    return {
      path: page.path,
      url: page.url,
      title: page.data.title,
      description: page.data.description,
      pageTree: await source.serializePageTree(source.getPageTree()),
    };
  });

export type DocsLoaderData = Awaited<ReturnType<typeof docsServerLoader>>;

const landingServerLoader = createServerFn({
  method: "GET",
}).handler(async () => {
  return {
    pageTree: await source.serializePageTree(source.getPageTree()),
  };
});

export type LandingLoaderData = Awaited<ReturnType<typeof landingServerLoader>>;

/**
 * The sidebar context provider is hoisted to the root shell so the shared
 * site header (rendered above this layout) can toggle the sidebar. The slot
 * must be a passthrough to avoid shadowing the hoisted provider.
 */
function sidebarProviderSlot({ children }: { children?: ReactNode }) {
  return children;
}

/** Shell header height; keeps sticky docs rows below it and the page at 100dvh. */
const shellHeaderHeight = "var(--fd-banner-height, 0px)";

function openKewekeFolders(node: PageTree.Node): PageTree.Node {
  if (node.type !== "folder") {
    return node;
  }

  const folderPath = node.$ref?.folder.replaceAll("\\", "/") ?? "";
  const openedNode = {
    ...node,
    children: node.children.map(openKewekeFolders),
  };
  if (folderPath.split("/").includes("keweke")) {
    openedNode.defaultOpen = true;
  }
  return openedNode;
}

/** Docs of other projects, hosted on their own sites, in switcher order. */
export const externalDocs = [
  {
    title: "CLANKA",
    description: "Long-term memory for chat companions.",
    url: "https://clanka.jfa.dev/",
  },
  {
    title: "MACHINE-MEMORY",
    description: "Project-scoped memory for LLM agents.",
    url: "https://machine-memory.jfa.dev/",
  },
  {
    title: "MANIFOLD",
    description: "Registry maintenance, provider migrations and Paperback backups.",
    url: "https://manifold.jfa.dev/",
  },
  {
    title: "Outfitting Manager",
    description: "Bootstrap and maintenance for personal development machines.",
    url: "https://outfitting.jfa.dev/",
  },
] as const;

/** Marks a link that leaves jfa.dev/docs and opens in a new tab. */
export function ExternalMark() {
  return (
    <>
      <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="sr-only">(opens in a new tab)</span>
    </>
  );
}

/**
 * Switcher entries for `externalDocs`. Tabs without a page-tree folder join
 * the active package's group and are never active; fumadocs' Link opens
 * their absolute URLs in a new tab.
 */
const externalTabs: Array<LayoutTab> = externalDocs.map(({ title, description, url }) => ({
  url,
  description,
  title: (
    <span className="inline-flex items-center gap-1">
      {title}
      <ExternalMark />
    </span>
  ),
}));

/** Shared DocsLayout wiring used by the landing page and every doc page. */
function DocsShell({
  tree,
  tabs,
  children,
}: {
  tree: PageTree.Root;
  tabs: Array<LayoutTab>;
  children: ReactNode;
}) {
  return (
    <DocsLayout
      nav={{ enabled: false }}
      tree={tree}
      tabs={tabs}
      tabMode="auto"
      // The shell header owns search and the sidebar toggle; keep both out of
      // the sidebar itself. The fumadocs footer (theme toggle) is removed
      // entirely in favor of the common ThemeToggle in the docs header.
      searchToggle={{ enabled: false }}
      themeSwitch={{ enabled: false }}
      sidebar={{ collapsible: false }}
      slots={{
        sidebar: {
          provider: sidebarProviderSlot,
          root: Sidebar,
          trigger: SidebarTrigger,
          useSidebar,
        },
      }}
      containerProps={{
        style: { minHeight: `calc(100dvh - ${shellHeaderHeight})` },
      }}
    >
      {children}
    </DocsLayout>
  );
}

export async function loadDocs(slugs: Array<string>): Promise<DocsLoaderData> {
  const data = await docsServerLoader({ data: slugs });
  await docs.getPage(data.path)?.preload();
  return data;
}

export async function loadLanding(): Promise<LandingLoaderData> {
  return landingServerLoader();
}

function Content({ path }: { path: string }) {
  const page = docs.getPage(path);
  if (!page) {
    throw new Error(`unknown page: ${path}`);
  }

  return (
    <DocsPage toc={page.toc}>
      <DocsTitle className="font-sans text-4xl leading-[0.95] font-semibold tracking-tighter uppercase sm:text-6xl">
        {page.title}
      </DocsTitle>
      <DocsDescription>{page.description}</DocsDescription>
      <DocsBody>
        <page.body components={useMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

export function DocsRouteView({ data }: { data: DocsLoaderData }) {
  const resolved = useFumadocsLoader(data);
  const tree = {
    ...resolved.pageTree,
    children: resolved.pageTree.children.map(openKewekeFolders),
  };

  return (
    <DocsShell tree={tree} tabs={[...getLayoutTabs(tree), ...externalTabs]}>
      <Content path={resolved.path} />
    </DocsShell>
  );
}

/**
 * Landing layout: same shell as doc pages, but without tabs so the package
 * dropdown never renders. The pathname matches no root folder, so fumadocs'
 * tree context falls back to the full tree and the sidebar lists every
 * package section at once.
 */
export function DocsLandingView({
  data,
  children,
}: {
  data: LandingLoaderData;
  children: ReactNode;
}) {
  const resolved = useFumadocsLoader(data);
  const { children: nodes } = resolved.pageTree;

  // Root folders render collapsed by default; open them so the landing
  // sidebar presents both packages' pages without extra clicks. The Keweke
  // sections use the same default-open behavior on the landing page.
  const tree = {
    ...resolved.pageTree,
    children: nodes.map((node) => {
      const opened = openKewekeFolders(node);
      return opened.type === "folder" && opened.root ? { ...opened, defaultOpen: true } : opened;
    }),
  };

  return (
    <DocsShell tree={tree} tabs={[]}>
      {children}
    </DocsShell>
  );
}
