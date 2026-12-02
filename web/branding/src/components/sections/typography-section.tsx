import { Kbd, KbdGroup } from "@jfa.dev/common/ui";
import tokens from "@jfalava/ui-brand/tokens.json" with { type: "json" };

import { Specimen } from "@/components/preview";
import { Section } from "@/components/section";

const FAMILIES = [
  {
    className: "font-sans text-lg font-semibold tracking-tight",
    font: tokens.font.sans,
    use: "UI, body, and page titles.",
  },
  {
    className: "font-serif text-lg font-semibold tracking-tighter uppercase",
    font: tokens.font.serif,
    use: "List titles the user can edit.",
  },
  {
    className: "font-mono text-lg font-semibold",
    font: tokens.font.mono,
    use: "Kbd, class names, token names.",
  },
];

export function TypographySection() {
  return (
    <Section
      description="IBM Plex Sans for UI. Zilla Slab for user-editable titles. Google Sans Code for shortcuts and tokens. The faces come from @jfalava/ui-brand and are served once for every app from /shared/fonts/; ui-brand also ships IBM Plex Sans as TTF for card renderers."
      id="typography"
      title="Typography"
    >
      <Specimen label="Families">
        <div className="grid max-w-3xl gap-6 sm:grid-cols-3">
          {FAMILIES.map(({ className, font, use }) => (
            <div className="space-y-1" key={font.family}>
              <p className={className}>{font.family}</p>
              <p className="text-sm text-muted-foreground">{use}</p>
            </div>
          ))}
        </div>
      </Specimen>
      <Specimen label="Roles">
        <div className="reading-measure space-y-4">
          <p className="type-page-title">Page title</p>
          <p className="type-meta">type-page-title · 36px → 60px at sm</p>
          <p className="type-section-title">Section title</p>
          <p className="type-meta">type-section-title · 24px → 30px at sm</p>
          <p className="type-body">
            Reading text uses type-body: 16px with a 1.625 line height and a reading-measure limit
            of 65ch.
          </p>
          <p className="type-ui">Standard UI labels use type-ui: 14px.</p>
          <p className="type-compact">Dense desktop controls use type-compact: 12px.</p>
          <p className="type-meta">Supporting metadata uses type-meta: 12px in muted-foreground.</p>
          <KbdGroup>
            <Kbd>⌘</Kbd>
            <Kbd>⇧</Kbd>
            <Kbd>U</Kbd>
          </KbdGroup>
          <p className="type-meta font-mono">
            text-label {tokens.text.label} · text-kbd {tokens.text.kbd} · text-kbd-xs{" "}
            {tokens.text["kbd-xs"]}
          </p>
          <p className="type-ui text-muted-foreground">
            Sub-12px type is reserved for keyboard notation and miniature illustrations, not
            ordinary interactive labels. OpenGraph artwork and Fumadocs reading layouts keep their
            own scales.
          </p>
        </div>
      </Specimen>
    </Section>
  );
}
