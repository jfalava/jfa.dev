import type { ListItem } from "@jfa.dev/common/lists";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ChangeResult, LiveStatus, Person, PublishResult, SavedList } from "../../keweke/model.ts";
import type { InventoryMatch } from "../../keweke/rules/inventory-match.ts";
import { validateItemDraft } from "../../keweke/rules/item-draft.ts";
import type { ItemDraft, ItemDraftErrors } from "../../keweke/rules/item-draft.ts";
import {
  NEW_SPREADSHEET_ROW_ID,
  SPREADSHEET_FIELDS,
  itemToEditDraft,
} from "../../keweke/rules/spreadsheet.ts";
import { BoxSize } from "../measure.ts";

/** The state and Messages of the page of one list, which its views (items.ts, dialogs.ts) share. */

export const NEW_ROW = NEW_SPREADSHEET_ROW_ID;

/** The shortcuts that the help names too. `F` and `N` are plain letters. */
export const chords = {
  sheet: "Mod+Shift+E",
  publish: "Mod+U",
  removeRow: "Mod+Backspace",
} as const;

export const ItemField = Schema.Literals(SPREADSHEET_FIELDS);
export type ItemField = typeof ItemField.Type;

const Fields = Schema.Struct({
  name: Schema.String,
  quantity: Schema.String,
  unit: Schema.String,
  amount: Schema.String,
  category: Schema.String,
});

/** An item's fields as they are typed. */
export const Draft = Schema.Struct({
  fields: Fields,
  /** Asked for once, so what is wrong with it shows. */
  isTried: Schema.Boolean,
  /** Sent as it is. Typing takes it back, so that the answer does not close it. */
  isSaving: Schema.Boolean,
});
export type Draft = typeof Draft.Type;

export const draftOf = (fields: ItemDraft): Draft => ({ fields, isTried: false, isSaving: false });

export const emptyDraft = draftOf({
  name: "",
  quantity: "1",
  unit: "",
  amount: "",
  category: "GENERAL",
});

const Cell = Schema.Struct({ row: Schema.String, field: ItemField });
export type Cell = typeof Cell.Type;

const Named = { id: Schema.String, name: Schema.String };

/** What a change of the list was, for what to do and say once it is made. */
export const Change = UiSchema.TaggedEnum({
  Added: { name: Schema.String },
  /** `isOut`: the last of an item in the inventory is used up, which puts it back on the list. */
  Edited: { ...Named, isOut: Schema.Boolean },
  Counted: { ...Named, isOut: Schema.Boolean },
  Checked: { ...Named, isChecked: Schema.Boolean },
  Removed: Named,
  Restored: { ...Named, isChecked: Schema.Boolean },
  Purged: Named,
  Retitled: {},
});
export type Change = typeof Change.Type;

export const Publishing = Schema.Struct({
  /** The name typed here, or `null` when the user has one. */
  name: Schema.NullOr(Schema.String),
  isRunning: Schema.Boolean,
  problem: Schema.NullOr(
    Schema.Literals(["unauthorized", "conflict", "alias-conflict", "failed", "name"]),
  ),
});

export const ListMessage = UiSchema.TaggedEnum({
  // What the page watches
  /** The id at the page's address, or `null` when no list is there. */
  Found: { id: Schema.NullOr(Schema.String) },
  FailedOpen: {},
  /** `undefined` when the storage is blocked. */
  ReadList: { list: Schema.UndefinedOr(Schema.NullOr(SavedList)) },
  ReadPerson: { person: Schema.NullOr(Person) },
  ChangedLive: { status: LiveStatus },
  MeasuredPane: { size: BoxSize },
  // The list
  Retitled: { title: Schema.String },
  Addressed: { address: Schema.NullOr(Schema.String) },
  FailedAddress: {},
  ClickedCopy: {},
  Copied: {},
  FailedCopy: {},
  ClickedReconnect: {},
  Searched: { text: Schema.String },
  // Its items
  Typed: { row: Schema.String, field: ItemField, text: Schema.String },
  FocusedCell: { cell: Cell },
  LeftSheet: {},
  /** Moves between a sheet's cells. */
  MovedCell: {
    from: Cell,
    to: Schema.Literals(["up", "down", "left", "right", "next", "previous"]),
  },
  ClickedEdit: { id: Schema.String },
  CanceledEdit: { id: Schema.String },
  /** Saves a row, or adds the new one. */
  Submitted: { row: Schema.String },
  Checked: { id: Schema.String, isChecked: Schema.Boolean },
  Stepped: { id: Schema.String, by: Schema.Literals([1, -1]) },
  ClickedRemove: { id: Schema.String },
  ClickedRestore: { archiveId: Schema.String },
  ClickedPurge: { archiveId: Schema.String },
  CanceledPurge: {},
  ConfirmedPurge: {},
  Changed: { change: Change, status: ChangeResult, list: Schema.NullOr(SavedList) },
  FailedChange: { change: Change },
  // Adding
  PressedNew: {},
  ClosedItemDialog: {},
  ToggledKeepAdding: {},
  CanceledDuplicate: {},
  ConfirmedDuplicate: {},
  // The rest
  PressedSearch: {},
  ToggledSheet: {},
  OpenedHelp: {},
  ClosedHelp: {},
  ClickedHistory: Named,
  ClosedHistory: {},
  PressedPublish: {},
  TypedName: { text: Schema.String },
  ConfirmedPublish: {},
  ClosedPublish: {},
  EndedPublish: { result: PublishResult },
  FailedPublish: {},
});
export type ListMessage = typeof ListMessage.Type;

export const ListModel = Schema.Struct({
  state: Schema.Literals(["loading", "open", "missing", "failed", "gone"]),
  id: Schema.NullOr(Schema.String),
  list: Schema.NullOr(SavedList),
  /** Absent until it is read, since an `undefined` reaches the browser as `null`. */
  person: Schema.optionalKey(Schema.NullOr(Person)),
  live: LiveStatus,
  /** Whether the pane has room for the whole table; a narrow one edits in a dialog. */
  isWide: Schema.Boolean,
  search: Schema.String,
  /** The rows in editing, by their item. */
  drafts: Schema.Record(Schema.String, Draft),
  newItem: Draft,
  /** The checks and quantities asked for that the list does not have yet, by item. */
  checks: Schema.Record(Schema.String, Schema.Boolean),
  counts: Schema.Record(Schema.String, Schema.Int),
  /** The items whose check could not be saved. */
  uncheckable: Schema.Array(Schema.String),
  isSheet: Schema.Boolean,
  /** The sheet's cell with the focus. */
  cell: Schema.NullOr(Cell),
  isAddOpen: Schema.Boolean,
  isKeepAdding: Schema.Boolean,
  /** The item in the inventory that the new one looks like. */
  duplicate: Schema.NullOr(Schema.Struct({ itemName: Schema.String, itemMeasure: Schema.String })),
  purging: Schema.NullOr(Schema.Struct({ archiveId: Schema.String, name: Schema.String })),
  history: Schema.NullOr(Schema.Struct(Named)),
  publishing: Schema.NullOr(Publishing),
  isHelpOpen: Schema.Boolean,
});
export type ListModel = typeof ListModel.Type;

export type H = Html.H<ListMessage>;

/** The inputs of the items, each at its tab, row and field. */
const CellInput = Html.ref("KewekeCell", "input");
export const cellAt = (scope: string, row: string, field: ItemField) =>
  CellInput.at(`${scope}-${row}-${field}`);

export const SearchInput = Html.ref("KewekeSearch", "input");

export const itemOf = (model: ListModel, id: string): ListItem | undefined =>
  model.list?.snapshot.items.find((item) => item.id === id);

const MAX_QUANTITY = 100_000;

/** An item's quantity with the steps not saved yet, and how far it can go. */
export const countOf = (model: ListModel, { id, quantity, checked }: ListItem) => ({
  count: model.counts[id] ?? quantity,
  // The last of an item in the inventory goes back on the list.
  least: checked ? 0 : 1,
  most: MAX_QUANTITY,
});

/** What the page shows of the items: those of its tab that match the search. */
export const shownItems = (
  { list, search }: ListModel,
  isInventory: boolean,
): ReadonlyArray<ListItem> => {
  const text = search.trim().toLowerCase();
  return (list?.snapshot.items ?? []).filter(
    (item) =>
      item.checked === isInventory &&
      [item.name, item.category, item.unit, item.amount].some((value) =>
        value.toLowerCase().includes(text),
      ),
  );
};

/** A row's fields: as they are typed, or else as the list has them. */
export const fieldsOf = (model: ListModel, row: string): ItemDraft | undefined => {
  if (row === NEW_ROW) {
    return model.newItem.fields;
  }
  const item = itemOf(model, row);
  return model.drafts[row]?.fields ?? (item && itemToEditDraft(item));
};

/** What is wrong with a draft, once it was tried. */
export const problemsOf = (draft: Draft | undefined, isInventory: boolean): ItemDraftErrors =>
  draft?.isTried === true
    ? validateItemDraft(draft.fields, { allowZeroQuantity: isInventory })
    : {};

/** What the views draw with. */
export type Context = Readonly<{
  scope: string;
  model: ListModel;
  isInventory: boolean;
  items: ReadonlyArray<ListItem>;
  /** The item in the inventory that the new one looks like, as it is typed. */
  match: InventoryMatch;
}>;
