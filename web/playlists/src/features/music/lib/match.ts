import type { PlaylistTrack } from "@/data/playlist-schema";

import type { NowPlayingTrack } from "../server/now-playing";

function norm(value: string): string {
  const withoutParens = value.replaceAll(/\s*\([^)]*\)/g, "");
  const withoutBrackets = withoutParens.replaceAll(/\s*\[[^\]]*\]/g, "");
  const withoutSuffix = withoutBrackets.replace(
    /\s*-\s*(remaster|remix|edit|version|mono|stereo).*/iu,
    "",
  );
  return withoutSuffix
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .trim()
    .replaceAll(/\s+/gu, " ");
}

/**
 * Fuzzy match a ListenBrainz now-playing track against a catalogue track.
 * Title must match; artist is a substring check to tolerate
 * "David Guetta, Dirty South" vs "David Guetta".
 */
export function isNowPlayingMatch(playlistTrack: PlaylistTrack, now: NowPlayingTrack): boolean {
  const aTitle = norm(playlistTrack.title);
  const bTitle = norm(now.title);
  if (aTitle !== bTitle) {
    return false;
  }
  const aArtist = norm(playlistTrack.artist);
  const bArtist = norm(now.artist);
  return aArtist === bArtist || aArtist.includes(bArtist) || bArtist.includes(aArtist);
}

/** Convenience: find the matched track in a list, if any. */
export function findNowPlayingInList(
  tracks: Array<PlaylistTrack>,
  now: NowPlayingTrack | null | undefined,
): PlaylistTrack | null {
  if (!now) {
    return null;
  }
  return tracks.find((t) => isNowPlayingMatch(t, now)) ?? null;
}
