import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import {
  pairingCodeSchema,
  passkeyProfileSchema,
  userProfileSchema,
} from "@jfa.dev/common/identities";
import type { DeviceProfile, PasskeyProfile } from "@jfa.dev/common/identities";
import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { SiteFooter } from "../Footer.ts";
import { PairingStatus } from "../keweke/api.ts";
import { watchPerson } from "../keweke/commands.ts";
import { Person, usernameOf } from "../keweke/model.ts";
import { texts } from "../keweke/text/index.ts";
import type { Text } from "../keweke/text/index.ts";
import { Locale, localeNames } from "../keweke/text/locale.ts";
import {
  ActAsUser,
  FindPairing,
  Outcome,
  Pending,
  ReadAccount,
  SaveLanguage,
  StartPairing,
  UserAction,
  userLayer,
  watchPairing,
} from "../keweke/user-commands.ts";

import { iconButton } from "./canvas/controls.ts";
import { actionsView, avatar, backLink, dialogView, notice } from "./keweke/parts.ts";

/** Who this browser is to Keweke: the user's name, account, devices and passkeys. */

const Account = Schema.Struct({
  profile: Schema.NullOr(Schema.toType(userProfileSchema)),
  passkeys: Schema.NullOr(Schema.Array(Schema.toType(passkeyProfileSchema))),
});

const UserMessage = UiSchema.TaggedEnum({
  ReadPerson: { person: Schema.NullOr(Person) },
  ReadAccount: { account: Account },
  FailedAccount: {},
  TypedName: { text: Schema.String },
  SubmittedName: {},
  /** Does what needs no question first. */
  Chose: { action: UserAction },
  /** Asks before it does it. */
  Asked: { action: UserAction },
  Canceled: {},
  TypedConfirmation: { text: Schema.String },
  Confirmed: {},
  Ended: { action: UserAction, outcome: Outcome },
  ClickedShowCode: {},
  StartedPairing: { code: Schema.String },
  ReadPairing: { pairing: PairingStatus },
  TypedCode: { text: Schema.String },
  SubmittedCode: {},
  FoundPairing: { pairing: PairingStatus },
  Failed: { title: Schema.String },
  PickedLanguage: { locale: Locale },
});
type UserMessage = typeof UserMessage.Type;

const UserModel = Schema.Struct({
  /** Absent until it is read, since an `undefined` reaches the browser as `null`. */
  person: Schema.optionalKey(Schema.NullOr(Person)),
  /** The user as the server knows them, once it said. */
  account: Schema.NullOr(Account),
  hasFailed: Schema.Boolean,
  /** The name as it is typed, or `null` while it is as saved. */
  name: Schema.NullOr(Schema.String),
  isNameTried: Schema.Boolean,
  /** One thing at a time: each is signed as who this browser is. */
  running: Schema.NullOr(UserAction),
  asking: Schema.NullOr(UserAction),
  confirmation: Schema.String,
  /** This browser's own code, for another device to approve. */
  code: Schema.NullOr(Schema.String),
  pairing: Schema.NullOr(PairingStatus),
  /** The code another browser shows, typed here. */
  typedCode: Schema.String,
  found: Schema.NullOr(Pending),
});
type UserModel = typeof UserModel.Type;

type H = Html.H<UserMessage>;

const readAccount = ({ userId, deviceId }: Person) =>
  ReadAccount.make({ userId, deviceId }).pipe(
    Command.match({
      onSuccess: (account) => UserMessage.ReadAccount({ account }),
      onFailure: () => UserMessage.FailedAccount(),
    }),
  );

const act = (action: UserAction) =>
  ActAsUser.make({ action }).pipe(
    Command.map((outcome: Outcome) => UserMessage.Ended({ action, outcome })),
  );

/** A typed code, whose capitals matter. */
const codeOf = (text: string): string | undefined => {
  const code = text.trim();
  return Schema.is(pairingCodeSchema)(code) ? code : undefined;
};

const nameOf = ({ name, person }: UserModel) => name ?? person?.username ?? "";

// VIEW

const sectionView = <C extends View.Children<UserMessage>>(
  h: H,
  title: string,
  about: string,
  children: C,
) =>
  h.section
    .class("keweke-section")
    .children(
      h.div.children(h.h2.children(title), h.p.children(about)),
      h.div.class("keweke-section-body").children(children),
    );

const button = (
  h: H,
  model: UserModel,
  label: string,
  message: UserMessage,
  variant?: "primary" | "destructive",
) =>
  h.button
    .class("ui-button")
    .attrs({ type: "button", "data-variant": variant })
    .disabled(model.running !== null)
    .on("click", message)
    .children(label);

const nameView = (h: H, t: Text, model: UserModel, scope: string) => {
  const id = `${scope}-username`;
  const isWrong = model.isNameTried && usernameOf(nameOf(model)) === undefined;
  return sectionView(h, t.user.username, t.user.aboutUsername, [
    h.div.class("keweke-form").children(
      h.input
        .class("keweke-text")
        .attrs({
          id,
          "aria-label": t.user.username,
          "aria-invalid": isWrong ? "true" : undefined,
          "aria-describedby": isWrong ? `${id}-problem` : undefined,
          maxlength: "48",
          autocomplete: "username",
          placeholder: t.user.yourName,
        })
        .value(nameOf(model))
        .on("input", ({ value }) => UserMessage.TypedName({ text: value }))
        .on("keydown", ({ key, composing }) =>
          key === "Enter" && !composing ? UserMessage.SubmittedName() : undefined,
        ),
      button(h, model, t.common.save, UserMessage.SubmittedName(), "primary"),
    ),
    isWrong && h.p.class("keweke-problem").attr("id", `${id}-problem`).children(t.user.invalidName),
  ]);
};

/** For a browser whose user the server does not know: make one, or join one. */
const joinViews = (h: H, t: Text, model: UserModel) => {
  const { code, pairing } = model;
  const status =
    pairing === null || pairing.status === "pending" ? t.user.pending : t.user[pairing.status];
  return [
    sectionView(h, t.user.account, t.user.aboutCreate, [
      button(
        h,
        model,
        model.running?._tag === "Create" ? t.user.creating : t.user.create,
        UserMessage.Chose({ action: UserAction.Create({ username: nameOf(model) }) }),
      ),
    ]),
    sectionView(h, t.user.usePasskey, t.user.aboutUsePasskey, [
      button(
        h,
        model,
        model.running?._tag === "JoinWithPasskey" ? t.user.waiting : t.user.pairWithPasskey,
        UserMessage.Chose({ action: UserAction.JoinWithPasskey() }),
      ),
    ]),
    sectionView(h, t.user.pair, t.user.aboutPair, [
      code === null
        ? button(h, model, t.user.showCode, UserMessage.ClickedShowCode())
        : h.div
            .class("grid justify-items-start gap-2")
            .children(
              h.output.class("keweke-code").attr("aria-label", t.user.code).children(code),
              h.p.class("text-sm").attr("role", "status").children(status),
              pairing?.status === "approved" &&
                button(
                  h,
                  model,
                  t.user.useName,
                  UserMessage.Chose({ action: UserAction.Join({ code }) }),
                  "primary",
                ),
              (pairing?.status === "expired" || pairing?.status === "missing") &&
                button(h, model, t.user.showCode, UserMessage.ClickedShowCode()),
            ),
    ]),
  ];
};

const approveView = (h: H, t: Text, model: UserModel, scope: string) =>
  sectionView(h, t.user.approve, t.user.aboutApprove, [
    h.div.class("keweke-form").children(
      h.input
        .class("keweke-text font-mono")
        .attrs({
          id: `${scope}-code`,
          "aria-label": t.user.code,
          placeholder: t.user.codeExample,
          autocomplete: "one-time-code",
          autocapitalize: "none",
          spellcheck: "false",
        })
        .value(model.typedCode)
        .on("input", ({ value }) => UserMessage.TypedCode({ text: value }))
        .on("keydown", ({ key, composing }) =>
          key === "Enter" && !composing ? UserMessage.SubmittedCode() : undefined,
        ),
      button(h, model, t.user.find, UserMessage.SubmittedCode()),
    ),
    model.found !== null &&
      h.div
        .class("keweke-form")
        .children(
          h.p.class("text-sm").attr("role", "status").children(t.user.waitingDevice),
          button(
            h,
            model,
            t.user.approveDevice,
            UserMessage.Chose({ action: UserAction.Approve({ pairing: model.found }) }),
            "primary",
          ),
        ),
  ]);

const deviceColumns = (
  h: H,
  t: Text,
  model: UserModel,
): ReadonlyArray<LedgerColumn<DeviceProfile, UserMessage>> => [
  {
    id: "device",
    heading: t.user.device,
    isRowHeader: true,
    className: "font-medium whitespace-nowrap",
    cell: ({ deviceId }) =>
      deviceId === model.person?.deviceId ? t.user.thisDevice : t.user.otherDevice,
  },
  {
    id: "id",
    heading: t.user.deviceId,
    className: "w-full max-w-0 truncate font-mono text-xs text-muted-foreground",
    cell: ({ deviceId }) => h.span.attr("title", deviceId).children(deviceId),
  },
  {
    id: "status",
    heading: t.user.status,
    className: "whitespace-nowrap text-muted-foreground",
    cell: ({ revokedAt }) => (revokedAt === null ? t.user.active : t.user.revoked),
  },
  {
    id: "actions",
    heading: t.common.actions,
    isHeadingHidden: true,
    cell: ({ deviceId, revokedAt }) => {
      const isRevoked = revokedAt !== null;
      const action = UserAction.RemoveDevice({ deviceId, isRevoked });
      return deviceId === model.person?.deviceId
        ? ""
        : button(
            h,
            model,
            isRevoked ? t.common.delete : t.user.revoke,
            isRevoked ? UserMessage.Chose({ action }) : UserMessage.Asked({ action }),
          );
    },
  },
];

const passkeyColumns = (
  h: H,
  t: Text,
  locale: Locale,
  passkeys: ReadonlyArray<PasskeyProfile>,
): ReadonlyArray<LedgerColumn<PasskeyProfile, UserMessage>> => {
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  return [
    {
      id: "passkey",
      heading: t.user.passkeyColumn,
      isRowHeader: true,
      className: "font-medium whitespace-nowrap",
      cell: (passkey) => t.user.passkey(passkeys.indexOf(passkey) + 1),
    },
    {
      id: "added",
      heading: t.user.addedOn,
      className: "whitespace-nowrap text-muted-foreground",
      cell: ({ createdAt }) => day.format(new Date(createdAt)),
    },
    {
      id: "sync",
      heading: t.user.sync,
      className: "w-full text-muted-foreground",
      cell: ({ synced }) => (synced ? t.user.synced : t.user.unsynced),
    },
    {
      id: "actions",
      heading: t.common.actions,
      isHeadingHidden: true,
      cell: (passkey) =>
        iconButton(
          h,
          `${t.common.delete} ${t.user.passkey(passkeys.indexOf(passkey) + 1)}`,
          Delete02Icon,
          UserMessage.Asked({ action: UserAction.DeletePasskey({ credentialId: passkey.id }) }),
        ),
    },
  ];
};

/** For a user the server knows. */
const accountViews = (h: H, t: Text, model: UserModel, scope: string, locale: Locale) => {
  const { account, hasFailed } = model;
  const passkeys = account?.passkeys ?? [];
  const waiting = hasFailed ? t.common.retry : t.lists.loading;
  return [
    approveView(h, t, model, scope),
    sectionView(h, t.user.devices, t.user.aboutDevices, [
      Ledger<DeviceProfile, UserMessage, string>(h, {
        label: t.user.devices,
        columns: deviceColumns(h, t, model),
        rows: account?.profile?.devices ?? [],
        rowId: ({ deviceId }) => deviceId,
        empty: waiting,
      }),
    ]),
    sectionView(h, t.user.passkeys, t.user.aboutPasskeys, [
      Ledger<PasskeyProfile, UserMessage, string>(h, {
        label: t.user.passkeys,
        columns: passkeyColumns(h, t, locale, passkeys),
        rows: passkeys,
        rowId: ({ id }) => id,
        empty: account === null ? waiting : t.user.noPasskeys,
      }),
      button(
        h,
        model,
        model.running?._tag === "AddPasskey" ? t.user.waiting : t.user.addPasskey,
        UserMessage.Chose({ action: UserAction.AddPasskey() }),
      ),
    ]),
  ];
};

const languageView = (h: H, t: Text, locale: Locale) =>
  sectionView(h, t.user.language, t.user.aboutLanguage, [
    h.div
      .class("site-segments")
      .attrs({ role: "group", "aria-label": t.user.language })
      .children(
        Locale.literals.map((each) =>
          h.button
            .key(each)
            .class("ui-segment")
            .attrs({ type: "button", lang: each, "aria-pressed": `${each === locale}` })
            .on("click", UserMessage.PickedLanguage({ locale: each }))
            .children(localeNames[each]),
        ),
      ),
  ]);

/** What each question says. The other actions need none. */
const questionOf = (t: Text, action: UserAction, username: string) => {
  switch (action._tag) {
    case "RemoveDevice":
      return { title: t.user.revoke, about: t.user.aboutRevoke, label: t.user.revoke };
    case "DeletePasskey":
      return {
        title: t.user.passkeyColumn,
        about: t.user.aboutDeletePasskey,
        label: t.common.delete,
      };
    case "LogOut":
      return { title: t.user.logOut, about: t.user.aboutLogOut, label: t.user.logOut };
    case "DeleteUser":
      return {
        title: t.user.deleteUser,
        about: t.user.aboutDelete(username),
        label: t.user.deleteUser,
      };
    default:
      return { title: t.user.clear, about: t.user.aboutData, label: t.user.clear };
  }
};

const questionView = (h: H, t: Text, model: UserModel, scope: string) => {
  const { asking } = model;
  const username = model.person?.username ?? "";
  const question = questionOf(t, asking ?? UserAction.ClearData(), username);
  const isTyped = asking?._tag === "DeleteUser";
  const id = `${scope}-confirmation`;
  return dialogView(h, {
    key: "question",
    isOpen: asking !== null,
    title: question.title,
    onClose: UserMessage.Canceled(),
    children: [
      h.p.children(question.about),
      isTyped &&
        h.div.class("ui-field").children(
          h.label.attr("for", id).children(t.user.typeToConfirm(username)),
          h.input
            .attrs({ id, autocomplete: "off", spellcheck: "false" })
            .value(model.confirmation)
            .on("input", ({ value }) => UserMessage.TypedConfirmation({ text: value })),
        ),
      actionsView(
        h,
        { label: t.common.cancel, message: UserMessage.Canceled() },
        {
          label: question.label,
          message: UserMessage.Confirmed(),
          variant: "destructive",
          isDisabled: isTyped && model.confirmation !== username,
        },
      ),
    ],
  });
};

export const KewekeUserPage = Html.component({
  name: "KewekeUserPage",
  props: Schema.Struct({ scope: Schema.String, locale: Locale }),
  model: UserModel,
  message: UserMessage,
})
  .make({
    init: () => ({
      account: null,
      hasFailed: false,
      name: null,
      isNameTried: false,
      running: null,
      asking: null,
      confirmation: "",
      code: null,
      pairing: null,
      typedCode: "",
      found: null,
    }),
    update: {
      ReadPerson: ($, { person }) => {
        const was = $.model.person;
        const isSame =
          was?.userId === person?.userId &&
          was?.deviceId === person?.deviceId &&
          was?.isRemote === person?.isRemote;
        // Someone else's account and codes go with them.
        const next = isSame
          ? $.evolve({ person })
          : $.evolve({ person, account: null, hasFailed: false, code: null, pairing: null });
        return !isSame && person?.isRemote === true ? next.run(readAccount(person)) : next;
      },
      ReadAccount: ($, { account }) => $.evolve({ account, hasFailed: false }),
      FailedAccount: ($) => $.evolve({ hasFailed: true }),
      TypedName: ($, { text }) => $.evolve({ name: text }),
      SubmittedName: ($) => {
        const username = usernameOf(nameOf($.model));
        if (username === undefined || $.model.running !== null) {
          return $.evolve({ isNameTried: true });
        }
        const action = UserAction.Rename({ username });
        return $.evolve({ running: action }).run(act(action));
      },
      Chose: ($, { action }) => {
        if ($.model.running !== null) {
          return $.model;
        }
        // A user is made under the name in the field above, saved or not.
        const username = action._tag === "Create" ? usernameOf(action.username) : undefined;
        if (action._tag === "Create" && username === undefined) {
          return $.evolve({ isNameTried: true });
        }
        return $.evolve({ running: action }).run(
          act(username === undefined ? action : UserAction.Create({ username })),
        );
      },
      Asked: ($, { action }) => $.evolve({ asking: action, confirmation: "" }),
      Canceled: ($) => $.evolve({ asking: null }),
      TypedConfirmation: ($, { text }) => $.evolve({ confirmation: text }),
      Confirmed: ($) => {
        const { asking, running } = $.model;
        return asking === null || running !== null
          ? $.model
          : $.evolve({ asking: null, running: asking }).run(act(asking));
      },
      Ended: ($, { action, outcome }) => {
        const { person } = $.model;
        const isNamed = action._tag === "Rename" || action._tag === "Create";
        const next = $.evolve({
          running: null,
          ...(isNamed && !outcome.isError ? { name: null, isNameTried: false } : undefined),
          ...(action._tag === "Approve" ? { found: null, typedCode: "" } : undefined),
        }).send(ToastProvider, notice(texts[$.props.locale].user[outcome.text], outcome.isError));
        return person?.isRemote === true ? next.run(readAccount(person)) : next;
      },
      ClickedShowCode: ($) =>
        $.evolve({ code: null, pairing: null }).run(
          StartPairing.make({}).pipe(
            Command.match({
              onSuccess: (code) => UserMessage.StartedPairing({ code }),
              onFailure: () => UserMessage.Failed({ title: texts[$.props.locale].user.failedCode }),
            }),
          ),
        ),
      StartedPairing: ($, { code }) => $.evolve({ code }),
      ReadPairing: ($, { pairing }) => $.evolve({ pairing }),
      TypedCode: ($, { text }) => $.evolve({ typedCode: text, found: null }),
      SubmittedCode: ($) => {
        const t = texts[$.props.locale];
        const code = codeOf($.model.typedCode);
        return code === undefined
          ? $.send(ToastProvider, notice(t.user.invalidCode, true))
          : $.run(
              FindPairing.make({ code }).pipe(
                Command.match({
                  onSuccess: (pairing) => UserMessage.FoundPairing({ pairing }),
                  onFailure: () => UserMessage.Failed({ title: t.user.failedApprove }),
                }),
              ),
            );
      },
      FoundPairing: ($, { pairing }) => {
        const t = texts[$.props.locale];
        return pairing.status === "pending"
          ? $.evolve({ found: pairing })
          : $.send(
              ToastProvider,
              notice(pairing.status === "expired" ? t.user.codeExpired : t.user.inactiveCode, true),
            );
      },
      Failed: ($, { title }) => $.send(ToastProvider, notice(title, true)),
      PickedLanguage: ($, { locale }) =>
        locale === $.props.locale
          ? $.model
          : $.run(SaveLanguage.make({ locale }).pipe(Command.asNoop)),
    },
    subscriptions: ({ model }) => [
      Subscription.make(
        "person",
        watchPerson.pipe(Stream.map((person) => UserMessage.ReadPerson({ person }))),
      ),
      model.code !== null &&
        Subscription.make(
          `pairing:${model.code}`,
          watchPairing(model.code).pipe(
            Stream.map((pairing) => UserMessage.ReadPairing({ pairing })),
          ),
        ),
    ],
    view: (h, model) => {
      const { scope, locale } = h.props;
      const t = texts[locale];
      const { person } = model;
      if (person === undefined) {
        return h.div.class("h-full overflow-y-auto").attr("lang", locale).children(SiteFooter(h));
      }
      const isRemote = person?.isRemote === true;
      return h.div
        .class("h-full overflow-y-auto")
        .attr("lang", locale)
        .children(
          h.div
            .class("keweke-user")
            .children(
              h.header
                .class("flex items-center gap-3")
                .children(
                  backLink(h, t.lists.title),
                  avatar(h, { id: person?.userId ?? "", username: person?.username ?? null }, 40),
                  h.div.children(
                    h.h1
                      .class("text-lg font-semibold tracking-tight")
                      .children(person?.username ?? t.user.anonymous),
                    h.p
                      .class("text-sm text-muted-foreground")
                      .children(isRemote ? t.user.remote : t.user.local),
                  ),
                ),
              nameView(h, t, model, scope),
              ...(isRemote ? accountViews(h, t, model, scope, locale) : joinViews(h, t, model)),
              languageView(h, t, locale),
              isRemote &&
                sectionView(h, t.user.session, t.user.aboutLogOut, [
                  button(
                    h,
                    model,
                    t.user.logOut,
                    UserMessage.Asked({ action: UserAction.LogOut() }),
                  ),
                ]),
              sectionView(h, t.user.data, t.user.aboutData, [
                button(
                  h,
                  model,
                  t.user.clear,
                  UserMessage.Asked({ action: UserAction.ClearData() }),
                ),
              ]),
              isRemote &&
                sectionView(h, t.user.deleteUser, t.user.aboutDelete(person.username ?? ""), [
                  button(
                    h,
                    model,
                    t.user.deleteUser,
                    UserMessage.Asked({ action: UserAction.DeleteUser() }),
                    "destructive",
                  ),
                ]),
              questionView(h, t, model, scope),
            ),
          SiteFooter(h),
        );
    },
  })
  .pipe(Component.provide(userLayer));
