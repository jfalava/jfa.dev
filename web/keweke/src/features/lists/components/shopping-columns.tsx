import type { ListItem } from "@jfa.dev/common/lists";
import { Button, Input } from "@jfa.dev/common/ui";
import NumberFlow from "@number-flow/react";
import { createColumnHelper, tableFeatures } from "@tanstack/react-table";
import type { ReactTable } from "@tanstack/react-table";
import { fbs } from "fbtee";
import { Check, History, Pencil, Trash2, X } from "lucide-react";

import type { LocalIdentity } from "@/features/auth/lib/local-identity";
import type { ItemDraftErrors } from "@/features/lists/lib/item-draft";

import {
  ItemCompletionCheckbox,
  ItemFieldError,
  ItemMeasure,
  QuantityStepper,
  SignedItemBadge,
} from "./list-item-elements";
import type { ItemEditDraft } from "./list-item-types";

export type ShoppingTableMeta = {
  editDraft?: ItemEditDraft;
  editErrors?: ItemDraftErrors;
  editingItemId?: string;
  identity?: LocalIdentity;
  isSaving: boolean;
  onAdjustQuantity: (itemId: string, nextQuantity: number) => void;
  onCancelEditing: () => void;
  onEditDraftChange: (field: keyof ItemEditDraft, value: string) => void;
  onRemove: (id: string) => void;
  onSaveEditing: () => void;
  onShowHistory?: (item: ListItem) => void;
  onStartEditing: (item: ListItem) => void;
  onToggle: (id: string, checked: boolean) => Promise<boolean>;
};

export const shoppingTableFeatures = tableFeatures({
  // SAFETY: TanStack consumes this metadata through the declared table feature contract.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the empty object only carries the meta type; the table receives the real meta at runtime
  tableMeta: {} as ShoppingTableMeta,
});
const shoppingColumnHelper = createColumnHelper<typeof shoppingTableFeatures, ListItem>();

export type ShoppingTableInstance = ReactTable<typeof shoppingTableFeatures, ListItem>;

function getShoppingTableMeta(table: { options: { meta?: ShoppingTableMeta } }): ShoppingTableMeta {
  if (!table.options.meta) {
    throw new Error("Shopping table metadata is missing");
  }
  return table.options.meta;
}

function itemStatus(item: ListItem): string {
  return item.checked
    ? fbs("Purchased", "Status of a shopping list item that has been bought")
    : fbs("Open", "Status of a shopping list item that still needs to be bought");
}

export function createShoppingColumns() {
  return shoppingColumnHelper.columns([
    shoppingColumnHelper.display({
      id: "line",
      header: fbs("No.", "Shopping list table column header for the row number"),
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {row.index + 1}
        </span>
      ),
    }),
    shoppingColumnHelper.display({
      id: "done",
      header: "",
      cell: ({ row, table }) => {
        const { onToggle } = getShoppingTableMeta(table);
        return <ItemCompletionCheckbox item={row.original} onToggle={onToggle} />;
      },
    }),
    shoppingColumnHelper.accessor("name", {
      id: "item",
      header: fbs("Item", "Shopping list table column header for the item name"),
      cell: ({ getValue, row, table }) => {
        const { editDraft, editErrors, editingItemId, onEditDraftChange } =
          getShoppingTableMeta(table);
        if (editingItemId === row.original.id) {
          return (
            <>
              <Input
                aria-label={fbs(
                  `Edit ${fbs.param("itemName", row.original.name)} name`,
                  "Accessible label of the field that edits a shopping list item's name",
                )}
                aria-describedby={
                  editErrors?.name ? `desktop-edit-name-error-${row.original.id}` : undefined
                }
                aria-invalid={editErrors?.name ? true : undefined}
                className="min-w-32 font-serif"
                maxLength={200}
                onChange={(event) => onEditDraftChange("name", event.target.value)}
                value={editDraft?.name ?? getValue()}
              />
              {editErrors?.name ? (
                <ItemFieldError
                  id={`desktop-edit-name-error-${row.original.id}`}
                  problem={editErrors.name}
                />
              ) : null}
            </>
          );
        }

        return (
          <span
            className={row.original.checked ? "font-serif text-muted-foreground" : "font-serif"}
          >
            {getValue()}
          </span>
        );
      },
    }),
    shoppingColumnHelper.accessor("quantity", {
      header: fbs("Qty", "Shopping list table column header for the item quantity, abbreviated"),
      cell: ({ getValue, row, table }) => {
        const { editDraft, editErrors, editingItemId, onAdjustQuantity, onEditDraftChange } =
          getShoppingTableMeta(table);
        if (editingItemId === row.original.id) {
          const draftQuantity = Number(editDraft?.quantity);
          const minimumQuantity = row.original.checked ? 0 : 1;
          const isDraftQuantityValid =
            Number.isInteger(draftQuantity) &&
            draftQuantity >= minimumQuantity &&
            draftQuantity <= 100_000;
          return (
            <>
              <span className="flex items-center justify-between gap-0.5">
                <Input
                  aria-label={fbs(
                    `Edit ${fbs.param("itemName", row.original.name)} quantity`,
                    "Accessible label of the field that edits a shopping list item's quantity",
                  )}
                  aria-describedby={
                    editErrors?.quantity
                      ? `desktop-edit-quantity-error-${row.original.id}`
                      : undefined
                  }
                  aria-invalid={editErrors?.quantity ? true : undefined}
                  className="w-16 text-right font-mono"
                  inputMode="numeric"
                  maxLength={6}
                  onChange={(event) => onEditDraftChange("quantity", event.target.value)}
                  value={editDraft?.quantity ?? String(getValue())}
                />
                <QuantityStepper
                  isDisabled={!isDraftQuantityValid}
                  itemName={row.original.name}
                  minimumQuantity={minimumQuantity}
                  onAdjust={(nextQuantity) => onEditDraftChange("quantity", String(nextQuantity))}
                  quantity={isDraftQuantityValid ? draftQuantity : 1}
                  size="icon-sm"
                />
              </span>
              {editErrors?.quantity ? (
                <ItemFieldError
                  id={`desktop-edit-quantity-error-${row.original.id}`}
                  problem={editErrors.quantity}
                />
              ) : null}
            </>
          );
        }

        return (
          <span className="flex items-center justify-between gap-0.5">
            <NumberFlow
              className="font-mono text-xs"
              format={{ useGrouping: false }}
              value={getValue()}
            />
            <QuantityStepper
              itemName={row.original.name}
              minimumQuantity={row.original.checked ? 0 : 1}
              onAdjust={(nextQuantity) => onAdjustQuantity(row.original.id, nextQuantity)}
              quantity={row.original.quantity}
              size="icon-sm"
            />
          </span>
        );
      },
    }),
    shoppingColumnHelper.accessor("unit", {
      header: fbs(
        "Unit",
        "Shopping list table column header for the item's unit, such as box or bag",
      ),
      cell: ({ getValue, row, table }) => {
        const { editDraft, editErrors, editingItemId, onEditDraftChange } =
          getShoppingTableMeta(table);
        if (editingItemId === row.original.id) {
          return (
            <>
              <Input
                aria-label={fbs(
                  `Edit ${fbs.param("itemName", row.original.name)} unit`,
                  "Accessible label of the field that edits a shopping list item's unit, such as box or bag",
                )}
                aria-describedby={
                  editErrors?.unit ? `desktop-edit-unit-error-${row.original.id}` : undefined
                }
                aria-invalid={editErrors?.unit ? true : undefined}
                className="w-20 font-serif md:text-xs"
                maxLength={32}
                onChange={(event) => onEditDraftChange("unit", event.target.value)}
                value={editDraft?.unit ?? getValue()}
              />
              {editErrors?.unit ? (
                <ItemFieldError
                  id={`desktop-edit-unit-error-${row.original.id}`}
                  problem={editErrors.unit}
                />
              ) : null}
            </>
          );
        }

        return <span className="font-serif text-xs">{getValue()}</span>;
      },
    }),
    shoppingColumnHelper.accessor("amount", {
      header: fbs(
        "Amount each",
        "Shopping list table column header for the amount in each unit, such as 250g",
      ),
      cell: ({ getValue, row, table }) => {
        const { editDraft, editErrors, editingItemId, onEditDraftChange } =
          getShoppingTableMeta(table);
        if (editingItemId === row.original.id) {
          return (
            <>
              <Input
                aria-label={fbs(
                  `Edit ${fbs.param("itemName", row.original.name)} amount each`,
                  "Accessible label of the field that edits the amount in each unit of a shopping list item, such as 250g",
                )}
                aria-describedby={
                  editErrors?.amount ? `desktop-edit-amount-error-${row.original.id}` : undefined
                }
                aria-invalid={editErrors?.amount ? true : undefined}
                className="w-28 font-serif md:text-xs"
                maxLength={64}
                onChange={(event) => onEditDraftChange("amount", event.target.value)}
                placeholder={fbs(
                  "optional",
                  "Lowercase placeholder in the amount each field, which may be left empty",
                )}
                value={editDraft?.amount ?? getValue()}
              />
              {editErrors?.amount ? (
                <ItemFieldError
                  id={`desktop-edit-amount-error-${row.original.id}`}
                  problem={editErrors.amount}
                />
              ) : null}
            </>
          );
        }

        return <span className="font-serif text-xs">{getValue() || "—"}</span>;
      },
    }),
    shoppingColumnHelper.accessor("category", {
      header: fbs("Category", "Shopping list table column header for the item category"),
      cell: ({ getValue, row, table }) => {
        const { editDraft, editErrors, editingItemId, onEditDraftChange } =
          getShoppingTableMeta(table);
        if (editingItemId === row.original.id) {
          return (
            <>
              <Input
                aria-label={fbs(
                  `Edit ${fbs.param("itemName", row.original.name)} category`,
                  "Accessible label of the field that edits a shopping list item's category",
                )}
                aria-describedby={
                  editErrors?.category
                    ? `desktop-edit-category-error-${row.original.id}`
                    : undefined
                }
                aria-invalid={editErrors?.category ? true : undefined}
                className="w-28 font-serif md:text-xs"
                maxLength={64}
                onChange={(event) => onEditDraftChange("category", event.target.value)}
                value={editDraft?.category ?? getValue()}
              />
              {editErrors?.category ? (
                <ItemFieldError
                  id={`desktop-edit-category-error-${row.original.id}`}
                  problem={editErrors.category}
                />
              ) : null}
            </>
          );
        }

        return <span className="font-serif text-xs text-muted-foreground">{getValue()}</span>;
      },
    }),
    shoppingColumnHelper.display({
      id: "signed",
      header: fbs(
        "Signed",
        "Shopping list table column header for the user who added or last edited the item",
      ),
      cell: ({ row, table }) => {
        const { identity } = getShoppingTableMeta(table);
        return <SignedItemBadge identity={identity} item={row.original} />;
      },
    }),
    shoppingColumnHelper.display({
      id: "status",
      header: fbs(
        "Status",
        "Shopping list table column header for whether the item is open or purchased",
      ),
      cell: ({ row }) => (
        <span
          className={
            row.original.checked ? "text-xs text-muted-foreground" : "text-xs text-primary"
          }
        >
          {itemStatus(row.original)}
        </span>
      ),
    }),
    shoppingColumnHelper.display({
      id: "actions",
      header: "",
      cell: ({ row, table }) => {
        const {
          editingItemId,
          isSaving,
          onCancelEditing,
          onRemove,
          onSaveEditing,
          onShowHistory,
          onStartEditing,
        } = getShoppingTableMeta(table);
        return editingItemId === row.original.id ? (
          <div className="flex items-center gap-1">
            <Button
              aria-label={fbs(
                `Save changes to ${fbs.param("itemName", row.original.name)}`,
                "Accessible label of the button that saves edits to a shopping list item",
              )}
              isDisabled={isSaving}
              onPress={onSaveEditing}
              size="icon-sm"
            >
              <Check />
            </Button>
            <Button
              aria-label={fbs(
                `Cancel editing ${fbs.param("itemName", row.original.name)}`,
                "Accessible label of the button that discards edits to a shopping list item",
              )}
              isDisabled={isSaving}
              onPress={onCancelEditing}
              size="icon-sm"
              variant="ghost"
            >
              <X />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            {onShowHistory ? (
              <Button
                aria-label={fbs(
                  `Show history for ${fbs.param("itemName", row.original.name)}`,
                  "Accessible label of the button that opens a shopping list item's change history",
                )}
                className="size-7 px-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                onPress={() => onShowHistory(row.original)}
                variant="ghost"
              >
                <History className="size-3.5" />
              </Button>
            ) : null}
            <Button
              aria-label={fbs(
                `Edit ${fbs.param("itemName", row.original.name)}`,
                "Accessible label of the button that starts editing a shopping list item",
              )}
              className="size-7 px-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              isDisabled={isSaving}
              onPress={() => onStartEditing(row.original)}
              variant="ghost"
            >
              <Pencil className="size-3.5" />
            </Button>
            <Button
              aria-label={fbs(
                `Remove ${fbs.param("itemName", row.original.name)}`,
                "Accessible label of the button that removes a shopping list item",
              )}
              className="size-7 px-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              isDisabled={isSaving}
              onPress={() => onRemove(row.original.id)}
              variant="ghost"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        );
      },
    }),
  ]);
}

// Keep this cell component stable so another row's save cannot reset pending feedback.
const mobileCompletionColumn = shoppingColumnHelper.display({
  id: "done",
  // A function so the label is translated at render, not when this module loads.
  header: () => fbs("Done", "Mobile shopping list column header for the purchased checkbox"),
  cell: ({ row, table }) => (
    <ItemCompletionCheckbox
      className="size-11 shrink-0 justify-center rounded-md"
      item={row.original}
      onToggle={getShoppingTableMeta(table).onToggle}
    />
  ),
});

export function createMobileShoppingColumns({
  identity,
  isSaving,
  onAdjustQuantity,
  onRemove,
  onShowHistory,
  onStartEditing,
}: {
  identity?: LocalIdentity;
  isSaving: boolean;
  onAdjustQuantity: (itemId: string, nextQuantity: number) => void;
  onRemove: (id: string) => void;
  onShowHistory?: (item: ListItem) => void;
  onStartEditing: (item: ListItem) => void;
}) {
  return shoppingColumnHelper.columns([
    mobileCompletionColumn,
    shoppingColumnHelper.display({
      id: "item",
      header: fbs("Item", "Shopping list table column header for the item name"),
      cell: ({ row }) => (
        <div className="min-w-0 py-1">
          <p
            className={
              row.original.checked
                ? "truncate font-serif font-medium text-muted-foreground"
                : "truncate font-serif font-medium"
            }
          >
            {row.original.name}
          </p>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
            <ItemMeasure item={row.original} />
            <span aria-hidden="true">·</span>
            <span className="font-serif">{row.original.category}</span>
            <span aria-hidden="true">·</span>
            <span>{itemStatus(row.original)}</span>
          </div>
          <div className="mt-1">
            <SignedItemBadge identity={identity} item={row.original} />
          </div>
        </div>
      ),
    }),
    shoppingColumnHelper.display({
      id: "actions",
      header: fbs(
        "Actions",
        "Mobile shopping list column header for the item's history, quantity, edit and remove buttons",
      ),
      cell: ({ row }) => (
        <div className="flex shrink-0 flex-wrap items-center gap-0.5">
          {onShowHistory ? (
            <Button
              aria-label={fbs(
                `Show history for ${fbs.param("itemName", row.original.name)}`,
                "Accessible label of the button that opens a shopping list item's change history",
              )}
              className="size-11 p-0"
              onPress={() => onShowHistory(row.original)}
              variant="ghost"
            >
              <History className="size-4" />
            </Button>
          ) : null}
          <QuantityStepper
            buttonClassName="size-11 p-0"
            itemName={row.original.name}
            minimumQuantity={row.original.checked ? 0 : 1}
            onAdjust={(nextQuantity) => onAdjustQuantity(row.original.id, nextQuantity)}
            quantity={row.original.quantity}
            size="icon"
          />
          <Button
            aria-label={fbs(
              `Edit ${fbs.param("itemName", row.original.name)}`,
              "Accessible label of the button that starts editing a shopping list item",
            )}
            className="size-11 p-0"
            isDisabled={isSaving}
            onPress={() => onStartEditing(row.original)}
            variant="ghost"
          >
            <Pencil className="size-4" />
          </Button>
          <Button
            aria-label={fbs(
              `Remove ${fbs.param("itemName", row.original.name)}`,
              "Accessible label of the button that removes a shopping list item",
            )}
            className="size-11 p-0"
            isDisabled={isSaving}
            onPress={() => onRemove(row.original.id)}
            variant="ghost"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ),
    }),
  ]);
}
