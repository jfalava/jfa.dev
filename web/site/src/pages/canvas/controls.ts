import { Icon } from "@jfalava/ui-effect-ui/icon";
import type { IconData } from "@jfalava/ui-effect-ui/icon";
import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { Menu, NumberField } from "effect/ui/kit";

/** The fields and menus of the OpenGraph pages, on `@jfalava/ui-look`'s classes. */

// TEXT

const DraftInput = Html.ref("DraftInput", "input");

const DraftMessage = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Finished: {},
  Canceled: {},
});

const DraftEvents = UiSchema.TaggedEnum({
  /** Enter, or the focus left. `text` is the value itself when nothing was typed. */
  Committed: { text: Schema.String },
  Canceled: {},
});

/** A text input that reports once the user is done, not on every key. Escape takes it back. */
export const DraftField = Html.component({
  name: "DraftField",
  props: Schema.Struct({
    id: Schema.String,
    value: Schema.String,
    label: Schema.String,
    className: Schema.optional(Schema.String),
    /** Takes the focus, with its text selected, as it appears. */
    isFocused: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({ draft: Schema.NullOr(Schema.String) }),
  message: DraftMessage,
  events: DraftEvents,
}).make({
  init: ($) =>
    $.props.isFocused === true
      ? $.set({ draft: null }).run(
          HtmlCommand.focus(DraftInput.at($.props.id), () => Component.noop, {
            preventScroll: true,
          }),
          HtmlCommand.select(DraftInput.at($.props.id), () => Component.noop),
        )
      : { draft: null },
  update: {
    Typed: ($, { text }) => $.set({ draft: text }),
    Finished: ($) =>
      $.set({ draft: null }).emit(DraftEvents.Committed({ text: $.model.draft ?? $.props.value })),
    Canceled: ($) => $.set({ draft: null }).emit(DraftEvents.Canceled()),
  },
  view: (h, { draft }) =>
    h.input
      .ref(DraftInput.at(h.props.id))
      .class(h.props.className)
      .attrs({ id: h.props.id, "aria-label": h.props.label, autocomplete: "off" })
      .value(draft ?? h.props.value)
      .on("input", ({ value }) => DraftMessage.Typed({ text: value }))
      .on("blur", DraftMessage.Finished())
      .on("keydown", ({ key, composing }) =>
        composing
          ? undefined
          : key === "Enter"
            ? DraftMessage.Finished()
            : key === "Escape"
              ? DraftMessage.Canceled()
              : undefined,
      ),
});

const LiveMessage = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Finished: {},
});

/**
 * A field that reports every change. The change comes back as the field's value only once the
 * canvas took it, so until the user is done the field shows its own text: the value would
 * overwrite what was typed meanwhile.
 */
export const LiveField = Html.component({
  name: "LiveField",
  props: Schema.Struct({
    kind: Schema.Literals(["text", "color"]),
    value: Schema.String,
    /** Its accessible name, for a field no label surrounds. */
    label: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ draft: Schema.NullOr(Schema.String) }),
  message: LiveMessage,
  events: LiveMessage,
}).make({
  init: () => ({ draft: null }),
  update: {
    Typed: ($, typed) => $.set({ draft: typed.text }).emit(LiveMessage.Typed(typed)),
    Finished: ($) => $.set({ draft: null }).emit(LiveMessage.Finished()),
  },
  view: (h, { draft }) => {
    const { kind, value, label } = h.props;
    return kind === "text"
      ? h.textarea
          .attr("aria-label", label)
          .value(draft ?? value)
          .on("input", ({ value: text }) => LiveMessage.Typed({ text }))
          .on("blur", LiveMessage.Finished())
      : h.input
          .attrs({ type: "color", "aria-label": label })
          .value(draft ?? value)
          .on("input", ({ value: text }) => LiveMessage.Typed({ text }))
          .on("change", LiveMessage.Finished());
  },
});

// NUMBERS

const NumberMessage = UiSchema.TaggedEnum({
  Typed: { value: Schema.NullOr(Schema.Finite) },
  PressedEnter: {},
  /** `isRunning` while more changes may follow. */
  Changed: { value: Schema.Finite, isRunning: Schema.Boolean },
});

const NumberEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.Finite, isRunning: Schema.Boolean },
});

/**
 * A number with its name. The arrow keys change it as they are pressed, and a typed number
 * counts once the user presses Enter or leaves the field, so "1200" is never read as 1.
 */
const NumberInputField = Html.component({
  name: "NumberInput",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.Finite,
    min: Schema.optional(Schema.Finite),
    max: Schema.optional(Schema.Finite),
    step: Schema.optional(Schema.Finite),
  }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.Finite) }),
  message: NumberMessage,
  events: NumberEvents,
}).make({
  init: () => ({ typed: null }),
  update: {
    Typed: ($, { value }) => $.set({ typed: value }),
    PressedEnter: ($) => {
      const { min = -Infinity, max = Infinity } = $.props;
      return $.model.typed === null
        ? $.model
        : $.set({ typed: null }).emit(
            NumberEvents.Changed({
              value: Math.min(max, Math.max(min, $.model.typed)),
              isRunning: false,
            }),
          );
    },
    Changed: ($, changed) => $.set({ typed: null }).emit(NumberEvents.Changed(changed)),
  },
  view: (h) => {
    const { label, ...field } = h.props;
    return NumberField(h, {
      props: { ...field, format: { maximumFractionDigits: 2, useGrouping: false } },
      onEmit: {
        // Leaving the field asks again for a typed number, as "input-blur".
        Updated: ({ value, reason }) =>
          value !== null && (reason === "keyboard" || reason === "input-blur")
            ? NumberMessage.Changed({ value, isRunning: reason === "keyboard" })
            : NumberMessage.Typed({ value }),
        Committed: () => undefined,
      },
      view: (numberField) =>
        numberField
          .root(h.label)
          .class("ui-field canvas-field")
          .children(
            h.span.children(label),
            numberField.input(
              h.input.on("keydown", ({ key }) =>
                key === "Enter" ? NumberMessage.PressedEnter() : undefined,
              ),
            ),
          ),
    });
  },
});

export const NumberInput = <M>(
  h: Html.H<M>,
  config: Readonly<{
    key: string;
    label: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    onChange: (value: number, isRunning: boolean) => M;
  }>,
) => {
  const { key, onChange, ...props } = config;
  return NumberInputField(h, {
    key,
    props,
    onEmit: { Changed: ({ value, isRunning }) => onChange(value, isRunning) },
  });
};

// COLOURS

const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

/** The six digits a browser's colour picker reads; a canvas may hold any CSS colour. */
const pickerValue = (color: string) => {
  if (!HEX.test(color)) {
    return "#000000";
  }
  const digits = color.slice(1);
  return `#${digits.length < 6 ? digits.slice(0, 3).replaceAll(/./g, "$&$&") : digits.slice(0, 6)}`;
};

/** A colour as a swatch that opens the browser's picker, beside its hex digits. */
export const ColorInput = <M>(
  h: Html.H<M>,
  config: Readonly<{
    id: string;
    label: string;
    value: string;
    onChange: (color: string) => M;
    /** The picker closed. */
    onSettle: M;
  }>,
) =>
  h.div.class("ui-field canvas-field").children(
    h.label.attr("for", config.id).children(config.label),
    h.div.class("canvas-color").children(
      LiveField(h, {
        key: "picker",
        props: {
          kind: "color",
          value: pickerValue(config.value),
          label: `${config.label} picker`,
        },
        onEmit: {
          Typed: ({ text }) => config.onChange(text),
          Finished: () => config.onSettle,
        },
      }),
      DraftField(h, {
        key: "hex",
        props: { id: config.id, value: config.value, label: config.label },
        onEmit: {
          Committed: ({ text }) =>
            HEX.test(text.trim()) ? config.onChange(text.trim()) : undefined,
          Canceled: () => undefined,
        },
      }),
    ),
  );

// CHOICES

export const SelectInput = <M, Value extends string>(
  h: Html.H<M>,
  config: Readonly<{
    label: string;
    value: Value;
    options: ReadonlyArray<readonly [Value, string]>;
    onChange: (value: Value) => M;
  }>,
) =>
  h.label.class("ui-field canvas-field").children(
    h.span.children(config.label),
    h.select
      .value(config.value)
      .on("change", ({ value }) =>
        config.onChange(config.options.find(([option]) => option === value)?.[0] ?? config.value),
      )
      .children(
        config.options.map(([value, text]) =>
          h.option.key(value).attr("value", value).children(text),
        ),
      ),
  );

export const iconButton = <M>(
  h: Html.H<M>,
  label: string,
  icon: IconData,
  message: M,
  options: Readonly<{ isDisabled?: boolean; isPressed?: boolean }> = {},
) =>
  h.button
    .class("ui-icon-button")
    .attrs({
      type: "button",
      "aria-label": label,
      title: label,
      "aria-pressed": options.isPressed === undefined ? undefined : `${options.isPressed}`,
    })
    .disabled(options.isDisabled === true)
    .on("click", message)
    .children(Icon(h, icon, "ui-icon-sm"));

// MENUS

export type MenuEntry<M> = Readonly<{
  value: string;
  label: string;
  message: M;
  disabled?: boolean;
  separatorBefore?: boolean;
}>;

/** The parts a menu's list needs, which `Menu` and `ContextMenu` share. */
type MenuParts = Pick<
  Component.Headless.Parts<typeof Menu>,
  "positioner" | "popup" | "separator" | "item"
>;

/** The open list of a `Menu` or a `ContextMenu`. */
export const menuList = <M>(h: Html.H<M>, parts: MenuParts, entries: ReadonlyArray<MenuEntry<M>>) =>
  parts
    .positioner(h.div)
    .class("ui-menu-positioner")
    .children(
      parts
        .popup(h.div)
        .class("ui-menu-popup canvas-menu")
        .children(
          entries.flatMap((entry) => [
            entry.separatorBefore === true &&
              parts.separator(h.div.key(`${entry.value}-rule`).class("ui-menu-separator")),
            parts
              .item({
                element: h.div.key(entry.value).class("ui-menu-option"),
                value: entry.value,
              })
              .children(h.span.class("ui-menu-option-label").children(entry.label)),
          ]),
        ),
    );

export const itemsOf = <M>(entries: ReadonlyArray<MenuEntry<M>>) =>
  entries.map(({ value, label, disabled }) => ({ value, label, disabled }));

export const pickedIn = <M>(entries: ReadonlyArray<MenuEntry<M>>, value: string) =>
  entries.find((entry) => entry.value === value)?.message;

/** A button that opens a menu under it. */
export const MenuButton = <M>(
  h: Html.H<M>,
  config: Readonly<{
    key: string;
    open: boolean;
    entries: ReadonlyArray<MenuEntry<M>>;
    label: string;
    className: string;
    children: View.Input<M>;
    onOpen: M;
    onClose: M;
  }>,
) =>
  Menu(h, {
    key: config.key,
    props: { open: config.open, align: "end", sideOffset: 4, items: itemsOf(config.entries) },
    onEmit: {
      RequestedOpen: () => config.onOpen,
      RequestedClose: () => config.onClose,
      Picked: ({ value }) => pickedIn(config.entries, value),
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) =>
      h.div.class("ui-contents").children(
        menu
          .trigger({ element: h.button.class(config.className) })
          .attrs({ "aria-label": config.label, title: config.label })
          .children(config.children),
        menuList(h, menu, config.entries),
      ),
  });
