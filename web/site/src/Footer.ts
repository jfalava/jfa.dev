import { Html } from "effect/ui/html";

/** The brand's signature element; entry.client.ts imports its stylesheet and script. */
const Signature = Html.customElement({ tag: "jfa-signature" });

/** The shared footer at the end of every page's content. */
export const SiteFooter = <Message>(h: Html.H<Message>) =>
  h.footer.class("site-footer").children(
    Signature(h).children(
      h.button.attrs({
        type: "button",
        "aria-label": "Animate Jorge Fernando Álava’s signature",
      }),
    ),
  );
