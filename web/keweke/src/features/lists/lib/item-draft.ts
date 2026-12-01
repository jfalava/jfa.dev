import { listItemFieldsSchema } from "@jfa.dev/common/lists";
import * as Match from "effect/Match";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type * as SchemaIssue from "effect/SchemaIssue";

/**
 * The string-based draft of an editable item row, as held by the new-item and
 * edit forms in the list page. The quantity is kept as a string while being
 * typed and is coerced to a number only for schema validation.
 */
export type ItemDraftField = "name" | "quantity" | "unit" | "amount" | "category";
export type ItemDraft = Record<ItemDraftField, string>;
/**
 * Stable codes for rejected draft fields. Components translate them with
 * `itemDraftProblemMessage` from `features/lists/components/item-draft-messages`.
 */
export type ItemDraftProblem =
  | "name-required"
  | "name-too-long"
  | "quantity-required"
  | "quantity-out-of-range"
  | "quantity-not-whole"
  | "unit-required"
  | "unit-too-long"
  | "amount-too-long"
  | "amount-invalid"
  | "category-required"
  | "category-too-long";

export type ItemDraftErrors = {
  name?: ItemDraftProblem;
  quantity?: ItemDraftProblem;
  unit?: ItemDraftProblem;
  amount?: ItemDraftProblem;
  category?: ItemDraftProblem;
};

type FieldProblem = {
  tooSmall?: ItemDraftProblem;
  tooBig?: ItemDraftProblem;
  invalid?: ItemDraftProblem;
  fallback: ItemDraftProblem;
};

type FieldProblems = {
  name: FieldProblem;
  quantity: FieldProblem;
  unit: FieldProblem;
  amount: FieldProblem;
  category: FieldProblem;
};

const FIELD_PROBLEMS: FieldProblems = {
  name: {
    tooSmall: "name-required",
    tooBig: "name-too-long",
    fallback: "name-required",
  },
  quantity: {
    tooSmall: "quantity-out-of-range",
    tooBig: "quantity-out-of-range",
    invalid: "quantity-not-whole",
    fallback: "quantity-not-whole",
  },
  unit: {
    tooSmall: "unit-required",
    tooBig: "unit-too-long",
    fallback: "unit-required",
  },
  amount: {
    tooBig: "amount-too-long",
    fallback: "amount-invalid",
  },
  category: {
    tooSmall: "category-required",
    tooBig: "category-too-long",
    fallback: "category-required",
  },
};

function isItemDraftField(value: PropertyKey | undefined): value is ItemDraftField {
  return (
    value === "name" ||
    value === "quantity" ||
    value === "unit" ||
    value === "amount" ||
    value === "category"
  );
}

/**
 * Validates a string-based item draft against the canonical item fields schema
 * and returns a per-field problem code for every rejected field. An empty
 * result means the draft passes the schema unchanged.
 */
export function validateItemDraft(
  draft: ItemDraft,
  options: { allowZeroQuantity?: boolean } = {},
): ItemDraftErrors {
  const result = Schema.decodeResult(listItemFieldsSchema, { errors: "all" })({
    name: draft.name,
    quantity: Number(draft.quantity),
    unit: draft.unit,
    amount: draft.amount,
    category: draft.category,
  });
  if (Result.isSuccess(result)) {
    if (draft.quantity.trim() === "") {
      return { quantity: "quantity-required" };
    }
    if (!options.allowZeroQuantity && Number(draft.quantity) === 0) {
      return { quantity: FIELD_PROBLEMS.quantity.tooSmall ?? FIELD_PROBLEMS.quantity.fallback };
    }
    return {};
  }

  const errors: ItemDraftErrors = {};
  if (draft.quantity.trim() === "") {
    errors.quantity = "quantity-required";
  }
  for (const { field, kind } of collectFieldIssues(result.failure.issue)) {
    if (!isItemDraftField(field) || errors[field]) {
      continue;
    }
    const problem = FIELD_PROBLEMS[field];
    if (kind === "too-small") {
      errors[field] = problem.tooSmall ?? problem.fallback;
    } else if (kind === "too-big") {
      errors[field] = problem.tooBig ?? problem.fallback;
    } else if (kind === "invalid") {
      errors[field] = problem.invalid ?? problem.fallback;
    } else {
      errors[field] = problem.fallback;
    }
  }
  return errors;
}

type DraftIssueKind = "too-small" | "too-big" | "invalid" | "other";

/**
 * Flattens an Effect schema failure into per-field issue kinds. Filter issues
 * carry the check id (e.g. `effect/schema/isMinLength`) that maps back to the
 * draft problem taxonomy; missing keys behave like an empty value.
 */
function collectFieldIssues(failure: SchemaIssue.Issue): Array<{
  field: PropertyKey | undefined;
  kind: DraftIssueKind;
}> {
  const collected: Array<{ field: PropertyKey | undefined; kind: DraftIssueKind }> = [];
  const walk = (issue: SchemaIssue.Issue, path: ReadonlyArray<PropertyKey>): void =>
    Match.value(issue).pipe(
      Match.tag("Pointer", (pointer) => walk(pointer.issue, [...path, ...pointer.path])),
      Match.tag("Composite", "AnyOf", (group) => {
        for (const inner of group.issues ?? []) {
          walk(inner, path);
        }
      }),
      Match.orElse((leaf) => {
        const field = path[0];
        collected.push({ field, kind: issueKind(leaf) });
      }),
    );
  walk(failure, []);
  return collected;
}

function issueKind(issue: SchemaIssue.Issue): DraftIssueKind {
  return Match.value(issue).pipe(
    Match.withReturnType<DraftIssueKind>(),
    Match.tag("MissingKey", () => "too-small"),
    Match.tag("Filter", (filterIssue) => {
      const id = filterIssue.filter.annotations?.representation?.id;
      if (id?.includes("isMinLength") || id?.includes("isGreaterThanOrEqualTo")) {
        return "too-small";
      }
      if (id?.includes("isMaxLength") || id?.includes("isLessThanOrEqualTo")) {
        return "too-big";
      }
      return "other";
    }),
    Match.tag("InvalidType", "InvalidValue", () => "invalid"),
    Match.orElse(() => "other"),
  );
}

export function hasItemDraftErrors(errors: ItemDraftErrors): boolean {
  return Object.keys(errors).length > 0;
}
