import { applyListMutation } from "@jfa.dev/common/lists";
import type { ListCommand, ListItem, ListSnapshot } from "@jfa.dev/common/lists";
import { cardMeta } from "@jfa.dev/common/site-head";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { fbs } from "fbtee";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { uuidv7 } from "uuidv7";

import { KewekeHeader } from "@/app/components/keweke-header";
import { useIsDesktop } from "@/app/hooks/use-desktop-media-query";
import { shouldShowPublishNudge } from "@/app/lib/publish-nudge";
import { routeCards } from "@/app/lib/route-cards";
import { ListIdentityCallout } from "@/features/auth/components/list-identity-callout";
import { ensureLocalIdentity, subscribeToLocalIdentity } from "@/features/auth/lib/local-identity";
import type { LocalIdentity } from "@/features/auth/lib/local-identity";
import { DeletedItemsHistory } from "@/features/lists/components/deleted-items-history";
import { DuplicateItemDialog } from "@/features/lists/components/duplicate-item-dialog";
import { ItemEntryHelpDialog } from "@/features/lists/components/item-entry-help-dialog";
import { ItemHistoryDialog } from "@/features/lists/components/item-history-dialog";
import { QuotedItemName } from "@/features/lists/components/list-item-elements";
import type { ItemEditDraft, NewItemDraft } from "@/features/lists/components/list-item-types";
import { ListPageHeader } from "@/features/lists/components/list-page-header";
import { LIST_VIEW_PANEL_ID } from "@/features/lists/components/list-view-tabs";
import { MobileNewItemDialog } from "@/features/lists/components/mobile-shopping-table";
import { PublishListDialog } from "@/features/lists/components/publish-list-dialog";
import { ShoppingTable } from "@/features/lists/components/shopping-table";
import { NEW_SPREADSHEET_ROW_ID } from "@/features/lists/components/spreadsheet-mode";
import { buildInventoryIndex, matchInventoryName } from "@/features/lists/lib/inventory-match";
import type { InventoryMatch } from "@/features/lists/lib/inventory-match";
import { hasItemDraftErrors, validateItemDraft } from "@/features/lists/lib/item-draft";
import type { ItemDraftErrors } from "@/features/lists/lib/item-draft";
import { ListCommandQueue } from "@/features/lists/lib/list-command-queue";
import { isListAddress } from "@/features/lists/lib/list-id";
import {
  applyMutation,
  createMutation,
  ensureListAlias,
  loadList,
  migrateList,
} from "@/features/lists/lib/list-repository";
import { itemsForListView, parseListView } from "@/features/lists/lib/list-view";
import type { ListView } from "@/features/lists/lib/list-view";
import {
  deleteLocalList,
  listLocalLists,
  subscribeToLocalLists,
} from "@/features/lists/lib/local-list-store";
import type { ListShareMeta } from "@/features/lists/lib/share-meta";
import { getListShareMeta, getRemoteList } from "@/features/lists/server/lists";
import { useRemoteListLiveSession } from "@/features/sync/hooks/use-remote-list-live";

type HistoryTarget = { itemId: string; itemName: string };
const EMPTY_ITEMS: Array<ListItem> = [];

/** A draft held back while the user decides about an apparent duplicate. */
type PendingDuplicate = { draft: NewItemDraft; match: InventoryMatch };

export const FOCUS_SEARCH_HOTKEY = "F";
export const FOCUS_NEW_ITEM_HOTKEY = "N";

type ListSearch = {
  tab?: string;
};

type ValidatedListSearch = {
  tab?: "inventory";
};

/** Page and link-preview description of a list, in the request's locale. */
function listShareDescription(meta: ListShareMeta): string {
  if (meta.itemCount === 0) {
    return fbs(
      "No items yet — add your first item to this shared shopping list.",
      "Link-preview description of a shared shopping list that has no items",
    );
  }
  return fbs(
    `${fbs.plural("item", meta.itemCount, { many: "items", name: "itemCount", showCount: "yes" })} · ${fbs.param("doneCount", meta.completedCount)} done`,
    "Link-preview description of a shared shopping list: its item count and how many are done",
  );
}

export const Route = createFileRoute("/$listId")({
  validateSearch: (search: ListSearch): ValidatedListSearch =>
    search.tab === "inventory" ? { tab: "inventory" } : {},
  beforeLoad: ({ params }) => {
    if (!isListAddress(params.listId)) {
      // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router expects beforeLoad to throw its notFound() result
      throw notFound();
    }
  },
  loader: async ({ params }): Promise<ListShareMeta | null> => {
    try {
      return await getListShareMeta({ data: params.listId });
    } catch {
      return null;
    }
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {};
    }
    const title = `${loaderData.title} - KEWEKE`;
    const description = listShareDescription(loaderData);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        ...cardMeta(routeCards.list.path),
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ],
    };
  },
  component: ListPage,
});

/** Emptying an inventory item moves it back to the list; tell the user it moved. */
function announceMovedToList(before: ListItem | undefined, committed: ListSnapshot | null): void {
  const after = committed?.items.find((item) => item.id === before?.id);
  if (before?.checked && after && !after.checked) {
    toast.success(
      <fbt desc="Toast shown when an inventory item's quantity reaches zero and it moves back to the shopping list">
        <fbt:param name="itemName">
          <QuotedItemName name={before.name} />
        </fbt:param>{" "}
        ran out · moved to the list.
      </fbt>,
    );
  }
}

function ListPage() {
  const { listId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const view = parseListView(tab);
  const [loadedList, setLoadedList] = useState<
    { backend: "local" | "remote"; snapshot: ListSnapshot } | undefined
  >();
  const [commandQueue] = useState(() => new ListCommandQueue());
  const [loadedRequestId, setLoadedRequestId] = useState<string>();
  const [isMigrating, setIsMigrating] = useState(false);
  const [isPublishConfirmOpen, setIsPublishConfirmOpen] = useState(false);
  const [isUserDialogOpen, setIsUserDialogOpen] = useState(false);
  const [userDialogMessage, setUserDialogMessage] = useState<string>();
  const [userDialogPurpose, setUserDialogPurpose] = useState<"identity" | "publish">("identity");
  const [publishError, setPublishError] = useState<string>();
  const [isItemEntryHelpOpen, setIsItemEntryHelpOpen] = useState(false);
  const [isSpreadsheetMode, setIsSpreadsheetMode] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [busyArchiveId, setBusyArchiveId] = useState<string>();
  const [historyTarget, setHistoryTarget] = useState<HistoryTarget>();
  const [unavailableReason, setUnavailableReason] = useState<string>();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isFirstList, setIsFirstList] = useState(false);
  const [filter, setFilter] = useState("");
  const [isNewItemDialogOpen, setIsNewItemDialogOpen] = useState(false);
  const [keepAddingItems, setKeepAddingItems] = useState(false);
  const [newItemDraft, setNewItemDraft] = useState<NewItemDraft>({
    name: "",
    quantity: "1",
    unit: "",
    amount: "",
    category: "GENERAL",
  });
  const [newItemAttempted, setNewItemAttempted] = useState(false);
  const [newItemErrors, setNewItemErrors] = useState<ItemDraftErrors>({});
  const [pendingDuplicate, setPendingDuplicate] = useState<PendingDuplicate>();
  const [isAddingDuplicate, setIsAddingDuplicate] = useState(false);
  const [identity, setIdentity] = useState<LocalIdentity>();

  if (isDesktop && isNewItemDialogOpen) {
    setIsNewItemDialogOpen(false);
  }

  const isSpreadsheetModeActive = isDesktop && isSpreadsheetMode;
  const handleSpreadsheetModeChange = useCallback(
    (isActive: boolean): void => {
      if (!isDesktop && isActive) {
        return;
      }
      setIsSpreadsheetMode(isActive);
    },
    [isDesktop],
  );

  const handleViewChange = useCallback(
    (nextView: ListView): void => {
      if (nextView === view) {
        return;
      }
      setFilter("");
      setIsNewItemDialogOpen(false);
      void navigate({
        to: "/$listId",
        params: { listId },
        replace: true,
        search: { tab: nextView === "inventory" ? "inventory" : undefined },
      });
    },
    [listId, navigate, view],
  );

  const focusSearchInput = useCallback((): void => {
    const element = document.getElementById("filter-items");
    if (element instanceof HTMLInputElement) {
      element.focus();
      element.select();
    }
  }, []);

  const focusNewItemInput = useCallback((): void => {
    if (!isDesktop) {
      if (view === "list") {
        setIsNewItemDialogOpen(true);
      }
      return;
    }
    const spreadsheetSelector = `[data-spreadsheet-row-id="${NEW_SPREADSHEET_ROW_ID}"][data-spreadsheet-field="name"]`;
    const spreadsheetElement = document.querySelector<HTMLInputElement>(spreadsheetSelector);
    // Matched by id and data attributes rather than the translated aria-label.
    const candidates = Array.from(
      document.querySelectorAll<HTMLInputElement>(
        `input#new-item-desktop, input${spreadsheetSelector}`,
      ),
    );
    const visibleCandidates = candidates.filter(
      (element) => element.offsetParent !== null && !element.disabled,
    );
    const visible = visibleCandidates[0] ?? spreadsheetElement;
    const target = visible ?? candidates[0] ?? spreadsheetElement;
    if (target) {
      target.focus();
      target.select();
    }
  }, [isDesktop, view]);

  useHotkeys(
    [
      { hotkey: FOCUS_SEARCH_HOTKEY, callback: focusSearchInput },
      { hotkey: FOCUS_NEW_ITEM_HOTKEY, callback: focusNewItemInput },
    ],
    { enabled: true },
  );

  useEffect(() => {
    let cancelled = false;
    const refreshIdentity = (): void => {
      void ensureLocalIdentity().then((nextIdentity) => {
        if (!cancelled) {
          setIdentity(nextIdentity);
        }
        return nextIdentity;
      });
    };
    refreshIdentity();
    const unsubscribe = subscribeToLocalIdentity(refreshIdentity);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadList(listId)
      .then((nextList) => {
        if (!cancelled) {
          setLoadedList(nextList ?? undefined);
          setLoadedRequestId(listId);
        }
        return nextList;
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedList(undefined);
          setUnavailableReason(
            fbs(
              "This list could not be opened.",
              "Message on the list page when loading the list failed",
            ),
          );
          setLoadedRequestId(listId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [listId]);

  const isLoading = loadedRequestId !== listId;
  const currentUnavailableReason = loadedRequestId === listId ? unavailableReason : undefined;

  useEffect(() => {
    if (loadedList?.backend !== "local") {
      // oxlint-disable-next-line react/set-state-in-effect -- sync external IndexedDB list count to local flag
      setIsFirstList(false);
      return undefined;
    }

    let cancelled = false;
    const refreshFirstList = (): void => {
      void listLocalLists().then((lists) => {
        if (!cancelled) {
          setIsFirstList(lists.length === 1 && lists[0]?.id === loadedList.snapshot.id);
        }
        return lists;
      });
    };

    refreshFirstList();
    const unsubscribe = subscribeToLocalLists(refreshFirstList);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [loadedList?.backend, loadedList?.snapshot.id]);

  const displayedNewItemErrors = newItemAttempted ? validateItemDraft(newItemDraft) : newItemErrors;

  // Declared ahead of the add callbacks below so they can close over `items`.
  const snapshot = loadedList?.snapshot;
  const items = snapshot?.items ?? EMPTY_ITEMS;

  const activeCount = items.filter((item) => !item.checked).length;
  const completedCount = items.length - activeCount;

  // Item names are tokenised once per snapshot rather than once per keystroke;
  // a snapshot may hold thousands of items.
  const inventoryIndex = useMemo(() => buildInventoryIndex(items), [items]);
  const newItemMatch = useMemo(
    () => matchInventoryName(newItemDraft.name, inventoryIndex),
    [inventoryIndex, newItemDraft.name],
  );

  const remoteListId = loadedList?.backend === "remote" ? loadedList.snapshot.id : undefined;

  const { refresh: refreshLiveSession, status: liveStatus } = useRemoteListLiveSession(
    remoteListId,
    {
      onSnapshot: (nextSnapshot) => {
        setLoadedList((current) => {
          if (
            !current ||
            current.backend !== "remote" ||
            current.snapshot.id !== nextSnapshot.id ||
            nextSnapshot.revision < current.snapshot.revision
          ) {
            return current;
          }
          return { backend: "remote", snapshot: nextSnapshot };
        });
      },
      onMutation: (mutation, appliedAt) => {
        setLoadedList((current) => {
          if (!current || current.backend !== "remote") {
            return current;
          }
          const next = applyListMutation(current.snapshot, mutation, appliedAt);
          return next ? { backend: "remote", snapshot: next } : current;
        });
      },
      onDeleted: () => {
        toast.info(
          fbs(
            "This list no longer exists.",
            "Toast shown when the open shopping list was deleted, before returning to the lists page",
          ),
        );
        void navigate({ to: "/" });
      },
    },
  );

  const isLiveDropped = liveStatus === "disconnected" && loadedList?.backend === "remote";

  const handleRefreshLive = async (): Promise<void> => {
    if (!remoteListId || isRefreshing) {
      return;
    }
    setIsRefreshing(true);
    try {
      const outcome = await refreshLiveSession();
      if (outcome === "reconnected") {
        toast.success(
          fbs(
            "Live updates reconnected.",
            "Toast shown when refreshing a shared list restores its live connection",
          ),
        );
        return;
      }

      // A dropped socket alone does not say why. Ask the server whether the
      // list still exists before deciding how to guide the user.
      let listStillExists = true;
      try {
        listStillExists = (await getRemoteList({ data: remoteListId })) !== null;
      } catch {
        // The remote service could not answer; treat the failure as unrecoverable.
      }
      if (!listStillExists) {
        await deleteLocalList(remoteListId);
        toast.info(
          fbs(
            "This list no longer exists.",
            "Toast shown when the open shopping list was deleted, before returning to the lists page",
          ),
        );
        await navigate({ to: "/" });
        return;
      }
      toast.error(
        fbs(
          "Could not restore live updates for this list.",
          "Toast shown when refreshing a shared list fails to restore its live connection",
        ),
      );
      await navigate({ to: "/" });
    } finally {
      setIsRefreshing(false);
    }
  };

  const commit = useCallback(
    async (command: ListCommand): Promise<ListSnapshot | null> => {
      if (!loadedList) {
        return null;
      }
      if (!identity) {
        return null;
      }
      if (loadedList.backend === "remote" && !identity.remoteUsername) {
        setUserDialogPurpose("identity");
        setUserDialogMessage(undefined);
        setIsUserDialogOpen(true);
        return null;
      }

      let result;
      try {
        result = await commandQueue.commit(loadedList.snapshot, async (base) =>
          applyMutation(
            base.id,
            loadedList.backend,
            await createMutation(base, command, identity, loadedList.backend),
          ),
        );
      } catch {
        if (loadedList.backend === "remote" && !identity.remoteUsername) {
          setUserDialogPurpose("identity");
          setUserDialogMessage(undefined);
          setIsUserDialogOpen(true);
        } else {
          toast.error(
            fbs(
              "Could not save this change. Please try again.",
              "Toast shown when saving a change to the shopping list fails",
            ),
          );
        }
        return null;
      }
      if (result.status === "missing") {
        toast.error(
          fbs(
            "This list no longer exists.",
            "Error toast shown when a change cannot be saved because the shopping list was deleted",
          ),
        );
        return null;
      }
      if (result.status === "unauthorized") {
        toast.error(
          fbs(
            "This user is not allowed to change the remote list.",
            "Toast shown when the current user lacks permission to change a shared list",
          ),
        );
        return null;
      }

      setLoadedList((current) =>
        current?.backend === loadedList.backend &&
        current.snapshot.id === result.snapshot.id &&
        current.snapshot.revision <= result.snapshot.revision
          ? { backend: loadedList.backend, snapshot: result.snapshot }
          : current,
      );
      if (result.status === "conflict") {
        toast.error(
          fbs(
            "This list changed elsewhere. Your view was refreshed.",
            "Toast shown when a change conflicts with an edit made on another device and the list is reloaded",
          ),
        );
        return null;
      }
      return result.snapshot;
    },
    [commandQueue, identity, loadedList],
  );

  const migrate = useCallback(async (): Promise<void> => {
    if (!loadedList || loadedList.backend !== "local") {
      return;
    }

    setIsMigrating(true);
    setPublishError(undefined);
    try {
      const result = await migrateList(loadedList.snapshot);
      if (result.status === "unauthorized") {
        setPublishError(
          fbs(
            "Could not finish publishing this list. Try again.",
            "Error in the publish-list dialog when the server rejects publishing",
          ),
        );
        return;
      }
      if (result.status === "conflict") {
        setPublishError(
          fbs(
            "A remote list already exists for this identifier.",
            "Error in the publish-list dialog when a shared list with the same ID already exists",
          ),
        );
        return;
      }
      if (result.status === "alias-conflict") {
        setPublishError(
          fbs(
            "That friendly address is already in use. Choose another one.",
            "Error in the publish-list dialog when the list's readable web address is taken",
          ),
        );
        return;
      }

      setLoadedList({ backend: "remote", snapshot: result.snapshot });
      setIsPublishConfirmOpen(false);
    } catch {
      setPublishError(
        fbs(
          "Could not publish this list right now. Check your connection and try again.",
          "Error in the publish-list dialog when the publish request fails, likely offline",
        ),
      );
    } finally {
      setIsMigrating(false);
    }
  }, [loadedList]);

  const requestMigration = useCallback((): void => {
    if (!identity?.username) {
      setUserDialogPurpose("publish");
      setUserDialogMessage(
        fbs(
          "Choose a name to continue.",
          "Message in the user dialog asking the user to pick a username before publishing a list",
        ),
      );
      setIsUserDialogOpen(true);
      return;
    }

    setPublishError(undefined);
    setIsPublishConfirmOpen(true);
  }, [identity?.username]);

  const handleUserDialogOpenChange = useCallback((isOpen: boolean): void => {
    setIsUserDialogOpen(isOpen);
    if (!isOpen) {
      setUserDialogMessage(undefined);
      setUserDialogPurpose("identity");
    }
  }, []);

  const handleUserDialogSaved = useCallback((): void => {
    if (userDialogPurpose !== "publish") {
      setIsUserDialogOpen(false);
      return;
    }

    if (!userDialogMessage) {
      return;
    }

    setIsUserDialogOpen(false);
    setUserDialogMessage(undefined);
    setIsPublishConfirmOpen(true);
  }, [userDialogMessage, userDialogPurpose]);

  const confirmMigration = useCallback((): void => {
    setPublishError(undefined);
    void migrate();
  }, [migrate]);

  const openIdentityDialog = useCallback((): void => {
    setUserDialogPurpose("identity");
    setUserDialogMessage(undefined);
    setIsUserDialogOpen(true);
  }, []);

  const renameList = useCallback(
    async (title: string): Promise<boolean> => {
      if (!loadedList) {
        return false;
      }

      setIsRenaming(true);
      try {
        const renamedSnapshot = await commit({ type: "rename-list", title });
        if (!renamedSnapshot) {
          return false;
        }

        if (renamedSnapshot.alias === null) {
          try {
            const result = await ensureListAlias(loadedList.backend, renamedSnapshot);
            setLoadedList({ backend: loadedList.backend, snapshot: result.snapshot });
            if (result.snapshot.alias) {
              await navigate({
                to: "/$listId",
                params: { listId: result.snapshot.alias },
                replace: true,
              });
            }
          } catch {
            toast.error(
              fbs(
                "Could not create that friendly address. Try a few letters or numbers.",
                "Toast shown when renaming a list cannot create a readable web address from the new title",
              ),
            );
          }
        }

        return true;
      } catch {
        toast.error(
          fbs(
            "Could not save the list title right now.",
            "Toast shown when renaming the shopping list fails",
          ),
        );
        return false;
      } finally {
        setIsRenaming(false);
      }
    },
    [commit, loadedList, navigate],
  );

  const updateItem = useCallback(
    async (itemId: string, draft: ItemEditDraft): Promise<boolean> => {
      const item = loadedList?.snapshot.items.find((candidate) => candidate.id === itemId);
      if (hasItemDraftErrors(validateItemDraft(draft, { allowZeroQuantity: item?.checked }))) {
        return false;
      }
      const name = draft.name.trim();
      const quantity = Number(draft.quantity);
      const unit = draft.unit.trim();
      const amount = draft.amount.trim();
      const category = draft.category.trim();

      try {
        const committed = await commit({
          type: "update-item",
          itemId,
          changes: { name, quantity, unit, amount, category },
        });
        announceMovedToList(item, committed);
        return committed !== null;
      } catch {
        toast.error(
          fbs(
            "Could not save the item right now.",
            "Toast shown when saving edits to a shopping list item fails",
          ),
        );
        return false;
      }
    },
    [commit, loadedList],
  );

  const showHistory = useCallback((item: Pick<ListItem, "id" | "name">): void => {
    setHistoryTarget({ itemId: item.id, itemName: item.name });
  }, []);

  const hideHistory = useCallback((): void => {
    setHistoryTarget(undefined);
  }, []);

  const updateDeletedItem = useCallback(
    async (command: ListCommand, archiveId: string): Promise<void> => {
      setBusyArchiveId(archiveId);
      try {
        const item = loadedList?.snapshot.deletedItems.find(
          (candidate) => candidate.archiveId === archiveId,
        );
        const committed = await commit(command);
        if (committed && item) {
          if (command.type === "restore-item") {
            toast.success(
              item.checked ? (
                <fbt desc="Toast shown when a deleted item is restored from history back into the inventory of purchased items">
                  <fbt:param name="itemName">
                    <QuotedItemName name={item.name} />
                  </fbt:param>{" "}
                  restored to inventory.
                </fbt>
              ) : (
                <fbt desc="Toast shown when a deleted item is restored from history back onto the shopping list">
                  <fbt:param name="itemName">
                    <QuotedItemName name={item.name} />
                  </fbt:param>{" "}
                  restored to the list.
                </fbt>
              ),
            );
          } else if (command.type === "purge-deleted-item") {
            toast.success(
              <fbt desc="Toast shown when an item is removed forever from the deleted-items history">
                <fbt:param name="itemName">
                  <QuotedItemName name={item.name} />
                </fbt:param>{" "}
                permanently deleted.
              </fbt>,
            );
          }
        }
      } catch {
        toast.error(
          fbs(
            "Could not update deleted-item history right now.",
            "Toast shown when restoring or permanently deleting an item from the deleted-items history fails",
          ),
        );
      } finally {
        setBusyArchiveId(undefined);
      }
    },
    [commit, loadedList],
  );

  const commitNewItem = useCallback(
    async (draft: NewItemDraft): Promise<boolean> => {
      const name = draft.name.trim();

      const committed = await commit({
        type: "add-item",
        item: {
          id: uuidv7(),
          name,
          quantity: Number(draft.quantity),
          unit: draft.unit.trim(),
          amount: draft.amount.trim(),
          category: draft.category.trim(),
        },
      });
      if (!committed) {
        return false;
      }

      setNewItemAttempted(false);
      setNewItemErrors({});
      setNewItemDraft({
        name: "",
        quantity: "1",
        unit: "",
        amount: "",
        category: "GENERAL",
      });
      if (isNewItemDialogOpen) {
        if (keepAddingItems) {
          requestAnimationFrame(() => document.getElementById("new-item-mobile")?.focus());
        } else {
          setIsNewItemDialogOpen(false);
        }
      }
      toast.success(
        <fbt desc="Toast shown after a new item is added to the shopping list">
          <fbt:param name="itemName">
            <QuotedItemName name={name} />
          </fbt:param>{" "}
          added to the list.
        </fbt>,
      );
      return true;
    },
    [commit, isNewItemDialogOpen, keepAddingItems],
  );

  const addItem = useCallback(async (): Promise<boolean> => {
    const draftErrors = validateItemDraft(newItemDraft);
    if (hasItemDraftErrors(draftErrors)) {
      setNewItemAttempted(true);
      setNewItemErrors(draftErrors);
      return false;
    }

    // `inventoryIndex` tracks the current snapshot, so this is checked against
    // whatever the inventory holds now, not against a value cached at keystroke
    // time.
    const match = matchInventoryName(newItemDraft.name, inventoryIndex);
    if (match.status !== "none") {
      setPendingDuplicate({ draft: newItemDraft, match });
      return false;
    }

    return commitNewItem(newItemDraft);
  }, [commitNewItem, inventoryIndex, newItemDraft]);

  // Takes the pending draft as an argument rather than reading it from state, so
  // the callback never closes over a stale value.
  const confirmDuplicateAdd = useCallback(
    async (pending: PendingDuplicate): Promise<void> => {
      setIsAddingDuplicate(true);
      try {
        if (await commitNewItem(pending.draft)) {
          setPendingDuplicate(undefined);
        }
      } finally {
        setIsAddingDuplicate(false);
      }
    },
    // commitNewItem is read inside the async body; dropping it would pin a
    // stale commit and commit against an outdated base revision.
    [commitNewItem],
  );

  const updateNewItemDraft = useCallback((field: keyof NewItemDraft, value: string): void => {
    setNewItemDraft((current) => ({ ...current, [field]: value }));
  }, []);

  const toggleItem = useCallback(
    async (id: string, checked: boolean): Promise<boolean> => {
      const item = loadedList?.snapshot.items.find((candidate) => candidate.id === id);
      const committed = await commit({ type: "set-item-checked", itemId: id, checked });
      if (committed && item) {
        toast.success(
          checked ? (
            <fbt desc="Toast shown when an item is checked off as purchased and moves to the inventory">
              <fbt:param name="itemName">
                <QuotedItemName name={item.name} />
              </fbt:param>{" "}
              purchased · moved to inventory.
            </fbt>
          ) : (
            <fbt desc="Toast shown when a purchased item is unchecked and moves from the inventory back to the shopping list">
              <fbt:param name="itemName">
                <QuotedItemName name={item.name} />
              </fbt:param>{" "}
              restored to the list.
            </fbt>
          ),
        );
      }
      return committed !== null;
    },
    [commit, loadedList],
  );

  const adjustQuantity = useCallback(
    (id: string, nextQuantity: number): void => {
      const item = loadedList?.snapshot.items.find((candidate) => candidate.id === id);
      const minimumQuantity = item?.checked ? 0 : 1;
      if (
        !Number.isInteger(nextQuantity) ||
        nextQuantity < minimumQuantity ||
        nextQuantity > 100_000
      ) {
        return;
      }
      void commit({ type: "update-item", itemId: id, changes: { quantity: nextQuantity } }).then(
        (committed) => announceMovedToList(item, committed),
      );
    },
    [commit, loadedList],
  );

  const removeItem = useCallback(
    (id: string): void => {
      const item = loadedList?.snapshot.items.find((candidate) => candidate.id === id);
      void commit({ type: "remove-item", itemId: id }).then((committed) => {
        if (committed && item) {
          toast.success(
            <fbt desc="Toast shown after an item is deleted from the shopping list or inventory">
              <fbt:param name="itemName">
                <QuotedItemName name={item.name} />
              </fbt:param>{" "}
              deleted.
            </fbt>,
          );
        }
        return undefined;
      });
    },
    [commit, loadedList],
  );

  const showPublishNudge = shouldShowPublishNudge({
    backend: loadedList?.backend,
    isFirstList,
    itemCount: items.length,
    title: snapshot?.title,
  });

  useEffect(() => {
    document.title = snapshot ? `${snapshot.title} - KEWEKE` : "keweke";
  }, [snapshot]);

  const viewItems = useMemo(() => itemsForListView(items, view), [items, view]);
  const visibleItems = useMemo(() => {
    const normalizedFilter = filter.trim().toLowerCase();
    if (!normalizedFilter) {
      return viewItems;
    }

    return viewItems.filter((item) =>
      [item.name, item.category, item.unit, item.amount].some((value) =>
        value.toLowerCase().includes(normalizedFilter),
      ),
    );
  }, [filter, viewItems]);

  if (isLoading) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col bg-background text-foreground">
        <KewekeHeader listId={listId} />
        <div className="app-frame flex min-h-0 flex-1 flex-col bg-background">
          <main className="page-gutters min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain py-6">
            <p className="text-sm text-muted-foreground">
              <fbt desc="Placeholder shown while a shopping list is loading">Loading list…</fbt>
            </p>
          </main>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col bg-background text-foreground">
        <KewekeHeader listId={listId} />
        <div className="app-frame flex min-h-0 flex-1 flex-col bg-background">
          <main className="page-gutters min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain py-6">
            <section className="max-w-prose">
              <h1 className="type-page-title">
                <fbt desc="Heading on the list page when the list cannot be found or opened">
                  This list isn&apos;t here
                </fbt>
              </h1>
              <p className="mt-4 text-sm text-muted-foreground">
                {currentUnavailableReason ??
                  fbs(
                    "This list is not available in local or remote storage.",
                    "Message on the list page when the list is neither on this device nor on the server",
                  )}
              </p>
            </section>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background text-foreground">
      <KewekeHeader
        backend={loadedList.backend}
        isMigrating={isMigrating}
        listId={listId}
        showPublishNudge={showPublishNudge}
        onMigrate={requestMigration}
        isUserDialogOpen={isUserDialogOpen}
        onUserDialogOpenChange={handleUserDialogOpenChange}
        onUserDialogSaved={handleUserDialogSaved}
        userDialogMessage={userDialogMessage}
        userDialogMessageTone="message"
        userDialogPurpose={userDialogPurpose}
      />
      <PublishListDialog
        alias={snapshot.alias}
        error={publishError}
        isOpen={isPublishConfirmOpen}
        isPublishing={isMigrating}
        listId={snapshot.id}
        onConfirm={confirmMigration}
        onOpenChange={setIsPublishConfirmOpen}
        willCreateRemoteUser={Boolean(identity?.username && !identity.remoteUsername)}
      />
      <ItemEntryHelpDialog isOpen={isItemEntryHelpOpen} onOpenChange={setIsItemEntryHelpOpen} />
      {pendingDuplicate ? (
        <DuplicateItemDialog
          draft={pendingDuplicate.draft}
          isOpen
          isAdding={isAddingDuplicate}
          match={pendingDuplicate.match}
          onAddAnyway={() => void confirmDuplicateAdd(pendingDuplicate)}
          onOpenChange={(nextIsOpen) => {
            if (!nextIsOpen) {
              setPendingDuplicate(undefined);
            }
          }}
        />
      ) : null}
      {historyTarget ? (
        <ItemHistoryDialog
          isOpen
          itemId={historyTarget.itemId}
          itemName={historyTarget.itemName}
          key={historyTarget.itemId}
          listId={snapshot.id}
          onOpenChange={(nextIsOpen) => {
            if (!nextIsOpen) {
              hideHistory();
            }
          }}
        />
      ) : null}
      <div className="app-frame flex min-h-0 flex-1 flex-col bg-background">
        <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
          {!identity ? (
            <ListIdentityCallout kind="loading" />
          ) : loadedList.backend === "remote" && !identity.remoteUsername ? (
            <ListIdentityCallout kind="remote" onAction={openIdentityDialog} />
          ) : loadedList.backend === "local" && isFirstList && !identity.username ? (
            <ListIdentityCallout kind="local" onAction={openIdentityDialog} />
          ) : null}
          <ListPageHeader
            activeCount={activeCount}
            alias={snapshot.alias}
            backend={loadedList.backend}
            completedCount={completedCount}
            filter={filter}
            isDesktop={isDesktop}
            isSpreadsheetMode={isSpreadsheetModeActive}
            isLiveDropped={isLiveDropped}
            isRefreshing={isRefreshing}
            isRenaming={isRenaming}
            listId={snapshot.id}
            onViewChange={handleViewChange}
            onFilterChange={setFilter}
            onOpenHelp={() => setIsItemEntryHelpOpen(true)}
            onRefresh={() => void handleRefreshLive()}
            onRename={renameList}
            onSpreadsheetModeChange={handleSpreadsheetModeChange}
            view={view}
            title={snapshot.title}
          />
          <section
            aria-labelledby={`list-view-tab-${view}`}
            className={
              view === "list" ? "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0" : undefined
            }
            id={LIST_VIEW_PANEL_ID}
            role="tabpanel"
            tabIndex={-1}
          >
            <div className="page-gutters border-b py-5">
              <h2 className="type-section-title">
                {view === "inventory" ? (
                  <fbt desc="Section heading for the inventory view, which holds purchased items">
                    Inventory
                  </fbt>
                ) : (
                  <fbt desc="Section heading for the shopping list view, which holds items still to buy">
                    List
                  </fbt>
                )}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {view === "inventory" ? (
                  <fbt desc="Count of purchased items under the inventory section heading">
                    <fbt:plural
                      count={viewItems.length}
                      many="purchased items"
                      name="itemCount"
                      showCount="yes"
                    >
                      purchased item
                    </fbt:plural>
                  </fbt>
                ) : (
                  <fbt desc="Count of items still to buy under the shopping list section heading">
                    <fbt:plural
                      count={viewItems.length}
                      many="items"
                      name="itemCount"
                      showCount="yes"
                    >
                      item
                    </fbt:plural>{" "}
                    to buy
                  </fbt>
                )}
              </p>
            </div>
            <ShoppingTable
              emptyMessage={
                filter.trim()
                  ? fbs(
                      "No matching items",
                      "Empty-table message when no items match the search filter",
                    )
                  : view === "inventory"
                    ? fbs(
                        "No purchased items yet",
                        "Empty-table message in the inventory view before anything was purchased",
                      )
                    : undefined
              }
              identity={identity}
              isSpreadsheetMode={isSpreadsheetModeActive}
              items={visibleItems}
              key={view}
              newItem={newItemDraft}
              newItemErrors={displayedNewItemErrors}
              newItemMatch={newItemMatch}
              onAdd={addItem}
              onAdjustQuantity={adjustQuantity}
              onNewItemChange={updateNewItemDraft}
              onRemove={removeItem}
              onShowHistory={loadedList.backend === "remote" ? showHistory : undefined}
              onSpreadsheetModeChange={handleSpreadsheetModeChange}
              onToggle={toggleItem}
              onUpdate={updateItem}
              showNewItemRow={view === "list"}
            />
            {view === "list" ? (
              <DeletedItemsHistory
                busyArchiveId={busyArchiveId}
                identity={identity}
                items={snapshot.deletedItems}
                onPurge={(archiveId) => {
                  void updateDeletedItem({ type: "purge-deleted-item", archiveId }, archiveId);
                }}
                onRestore={(archiveId) => {
                  void updateDeletedItem({ type: "restore-item", archiveId }, archiveId);
                }}
                onShowHistory={loadedList.backend === "remote" ? showHistory : undefined}
              />
            ) : null}
          </section>
        </main>
      </div>
      {!isDesktop && view === "list" ? (
        <MobileNewItemDialog
          newItem={newItemDraft}
          errors={displayedNewItemErrors}
          inventoryMatch={newItemMatch}
          isOpen={isNewItemDialogOpen}
          keepAdding={keepAddingItems}
          onAdd={addItem}
          onChange={updateNewItemDraft}
          onKeepAddingChange={setKeepAddingItems}
          onOpenChange={setIsNewItemDialogOpen}
        />
      ) : null}
    </div>
  );
}
