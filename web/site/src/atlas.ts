import brand from "@jfalava/ui-brand/package.json";

// Keep the Branding site's gallery order. Day mirrors the Night paths under day/.
const mark = (
  id: string,
  name: string,
  terrain: "tide" | "fold" | "wake" | "vortex" | "dune" | "pulse",
  wavelength: number,
  title: string,
) => {
  const path = id === "symbol" ? "symbol.svg" : `atlas/${id}.svg`;
  const base = `/assets/ui-brand/${brand.version}/`;
  const night = `${base}${path}`;
  const day = `${base}day/${path}`;
  return {
    id,
    name,
    terrain,
    wavelength,
    title,
    path,
    night,
    day,
    style: `--night:url(${night});--day:url(${day})`,
  };
};

export const atlasSymbol = mark("symbol", "Atlas", "tide", 1060, "Atlas");
export const atlasMarks = [
  atlasSymbol,
  mark("star", "Star", "fold", 640, "Polaris"),
  mark("sun", "Sun", "tide", 880, "First Light"),
  mark("eclipse", "Eclipse", "tide", 1350, "Totality"),
  mark("moon", "Moon", "tide", 1720, "Lunar Drift"),
  mark("comet", "Comet", "wake", 810, "Long Return"),
  mark("ornithopter", "Ornithopter", "wake", 1190, "Wingbeat"),
  mark("orbit", "Orbit", "vortex", 1420, "Apogee"),
  mark("lyra", "Lyra", "fold", 870, "Vega"),
  mark("binary", "Binary Stars", "fold", 520, "Twin Suns"),
  mark("black-hole", "Black Hole", "vortex", 1950, "Event Horizon"),
  mark("heighliner", "Heighliner", "wake", 1560, "Guild Passage"),
  mark("pulsar", "Pulsar", "pulse", 340, "Beacon"),
  mark("supernova", "Supernova", "fold", 990, "Afterglow"),
  mark("galaxy", "Spiral Galaxy", "vortex", 1080, "Andromeda"),
  mark("quasar", "Quasar", "vortex", 710, "Redshift"),
  mark("crysknife", "Crysknife", "fold", 1150, "Salt Blade"),
  mark("magnetar", "Magnetar", "pulse", 490, "Starquake"),
  mark("nebula", "Nebula", "tide", 720, "Stardust"),
  mark("lens", "Einstein Ring", "vortex", 1670, "Bent Light"),
  mark("spice", "Spice", "dune", 690, "Spice Winds"),
  mark("jupiter", "Jupiter", "tide", 2120, "Great Red Spot"),
  mark("transit", "Transit", "wake", 970, "Crossing"),
  mark("pleiades", "Pleiades", "fold", 440, "Seven Sisters"),
  mark("gom-jabbar", "Gom Jabbar", "fold", 760, "The Trial"),
  mark("flare", "Solar Flare", "wake", 620, "Solar Wind"),
  mark("wormhole", "Wormhole", "vortex", 870, "Shortcut"),
  mark("foldspace", "Foldspace", "fold", 1350, "Paper Sky"),
  mark("waves", "Gravitational Waves", "pulse", 660, "Ripple Effect"),
  mark("tidal", "Tidal Disruption", "tide", 1190, "Undertow"),
  mark("kilonova", "Kilonova", "pulse", 570, "Gold Rush"),
  mark("sandworm", "Sandworm", "dune", 980, "Deep Sand"),
  mark("web", "Cosmic Web", "fold", 370, "Filaments"),
  mark("gamma", "Gamma-Ray Burst", "pulse", 270, "Hard Light"),
  mark("echo", "Light Echo", "pulse", 800, "Light Years"),
  mark("thumper", "Thumper", "dune", 510, "Sand Signal"),
  mark("frb", "Fast Radio Burst", "pulse", 225, "Deep Static"),
];
