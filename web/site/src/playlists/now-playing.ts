import { Schema } from "effect";

/** What the owner is listening to, as ListenBrainz knows it. */

export const NowPlayingTrack = Schema.Struct({
  title: Schema.String,
  artist: Schema.String,
  album: Schema.NullOr(Schema.String),
  url: Schema.NullOr(Schema.String),
  artwork: Schema.NullOr(Schema.String),
});
export type NowPlayingTrack = typeof NowPlayingTrack.Type;

export const NowPlaying = Schema.Struct({
  /** `recent` is the last track played, if there is one. */
  status: Schema.Literals(["playing", "recent", "unavailable"]),
  track: Schema.NullOr(NowPlayingTrack),
  /** When this was read, in epoch milliseconds. */
  readAt: Schema.Finite,
});
export type NowPlaying = typeof NowPlaying.Type;

/** A listen this recent still counts as playing. */
export const GRACE_MS = 60_000;

/**
 * ListenBrainz drops a playing track now and then in the middle of a song, so a track keeps
 * playing here until a minute has gone by without a reading that confirms it.
 */
export const hold = (previous: NowPlaying | undefined, next: NowPlaying): NowPlaying =>
  previous?.status === "playing" &&
  next.status !== "playing" &&
  next.readAt - previous.readAt < GRACE_MS
    ? previous
    : next;

type Named = Readonly<{ title: string; artist: string }>;

/** A name without what services add to it, such as "(feat. …)" or " - 2011 Remaster". */
const plain = (name: string): string =>
  name
    .replaceAll(/\s*\([^)]*\)/gu, "")
    .replaceAll(/\s*\[[^\]]*\]/gu, "")
    .replace(/\s+-\s+.*\b(?:remaster(?:ed)?|remix|edit|version|mono|stereo)\b.*/iu, "")
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .trim()
    .replaceAll(/\s+/gu, " ");

/**
 * Finds the track of a list that is `played`. The titles must be the same; one artist may
 * contain the other, as "David Guetta, Dirty South" does "David Guetta".
 */
export const findPlayed = <Track extends Named>(
  tracks: ReadonlyArray<Track>,
  played: Named,
): Track | undefined => {
  const title = plain(played.title);
  const artist = plain(played.artist);
  return tracks.find((track) => {
    if (plain(track.title) !== title) {
      return false;
    }
    const own = plain(track.artist);
    return own.includes(artist) || artist.includes(own);
  });
};
