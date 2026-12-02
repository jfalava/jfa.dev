import { cardFile } from "@jfalava/ui-og/paths";

import { Specimen } from "@/components/preview";
import { Section } from "@/components/section";
import { cardSpecimens } from "@/lib/card-specimens";

const CARDS = [
  {
    path: "/",
    label: "Site card: every app's og/index.png, titled with the app's name and signed JFA.dev",
  },
  ...cardSpecimens.bylined.map((card) => ({ path: card.path, label: card.description })),
  ...cardSpecimens.plain.map((card) => ({
    path: card.path,
    label: "Without a byline: the panel shows the name alone",
  })),
];

export function CardsSection() {
  return (
    <Section
      description="Share cards from @jfalava/ui-og, drawn at build time and served as static files at og/<path>.png. The ticket layout keeps the title on white paper; the mesh behind the sine edge takes its colours from the brand and its shape from the page's path, so each page differs and rebuilds match byte for byte."
      id="cards"
      title="Cards"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {CARDS.map((card) => (
          <Specimen key={card.path} label={card.label}>
            <img
              alt=""
              className="aspect-[1200/630] w-full rounded-lg border border-border bg-muted"
              height={630}
              loading="lazy"
              src={`${import.meta.env.BASE_URL}${cardFile(card.path)}`}
              width={1200}
            />
          </Specimen>
        ))}
      </div>
    </Section>
  );
}
