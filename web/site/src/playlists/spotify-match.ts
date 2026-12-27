import type { PlaylistTrack } from "./catalog.ts";

/** Which of Spotify's search results is an Apple Music track (scripts/fetch-playlists.ts). */

export type SpotifyTrack = {
  uri: string;
  name: string;
  artists?: { items: Array<{ profile?: { name?: string } }> };
  duration?: { totalMilliseconds?: number };
};

/** The services time one recording up to 14 s apart; the closest other mix seen is 19 s apart. */
const MAX_DURATION_GAP_MS = 15_000;

function normalize(value: string): string {
  const withoutParens = value.replaceAll(/\s*\([^)]*\)/g, "");
  const withoutBrackets = withoutParens.replaceAll(/\s*\[[^\]]*\]/g, "");
  return withoutBrackets
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .replaceAll(/['‘’]/gu, "")
    .replaceAll(/[-‐‑‒–—―]+/gu, " ")
    .trim()
    .replaceAll(/\s+/gu, " ");
}

function baseTitle(value: string): string {
  // "How Soon Is Now - Dirty South Remix" -> "How Soon Is Now"
  const dash = value.split(/\s-\s/)[0] ?? value;
  return dash.trim();
}

type WantedTrack = Pick<PlaylistTrack, "title" | "artist" | "durationMs">;

/** Many songs share a title, so a match needs the same artist and about the same length too. */
function isSameRecording(want: WantedTrack, got: SpotifyTrack): boolean {
  const wantArtist = normalize(want.artist);
  const hasArtist = got.artists?.items.some(({ profile }) => {
    const artist = normalize(profile?.name ?? "");
    // Apple can put several artists in one name, such as "A & B".
    return artist !== "" && ` ${wantArtist} `.includes(` ${artist} `);
  });
  const gap = Math.abs((got.duration?.totalMilliseconds ?? Infinity) - want.durationMs);
  return hasArtist === true && gap <= MAX_DURATION_GAP_MS;
}

/** 2 is the same title, 1 the same without a mix's name, 0 a part of it, and -1 another song. */
export function scoreSpotifyMatch(want: WantedTrack, got: SpotifyTrack): number {
  if (!isSameRecording(want, got)) {
    return -1;
  }
  const wantTitle = normalize(want.title);
  const gotTitle = normalize(got.name);
  const gotBase = normalize(baseTitle(got.name));
  if (gotTitle === wantTitle) {
    return 2;
  }
  if (gotBase === wantTitle) {
    return 1;
  }
  return [gotTitle, gotBase].some((it) => it.includes(wantTitle) || wantTitle.includes(it))
    ? 0
    : -1;
}
