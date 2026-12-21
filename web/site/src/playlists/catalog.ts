import { Schema } from "effect";

/** The playlists, and what the site keeps of each one's tracks. */

export const PlaylistId = Schema.Literals([
  "20tracks",
  "replay-2026",
  "replay-2025",
  "replay-2024",
  "replay-2023",
  "replay-2022",
  "replay-2021",
]);
export type PlaylistId = typeof PlaylistId.Type;

export type Playlist = Readonly<{
  label: string;
  /** Its id in Apple Music. */
  appleId: string;
  /** The playlist still changes, so a refresh fetches it (scripts/fetch-playlists.ts). */
  isLive: boolean;
}>;

/**
 * A new playlist needs an id above, an entry here, and its first
 * `bun run fetch:playlists <id>`. A Replay stops changing once Apple closes its year.
 */
export const playlists: Readonly<Record<PlaylistId, Playlist>> = {
  "20tracks": { label: "#20tracks", appleId: "pl.u-9N9LL2eI2K5oXV", isLive: true },
  "replay-2026": { label: "Replay 2026", appleId: "pl.rp-eR22SyaDE5B", isLive: false },
  "replay-2025": { label: "Replay 2025", appleId: "pl.rp-dwRwS2ZlAVz", isLive: false },
  "replay-2024": { label: "Replay 2024", appleId: "pl.rp-Jxy4cLk5ZJ1", isLive: false },
  "replay-2023": { label: "Replay 2023", appleId: "pl.rp-M88vUndxbZY", isLive: false },
  "replay-2022": { label: "Replay 2022", appleId: "pl.rp-2ZZ3CW4oQX1", isLive: false },
  "replay-2021": { label: "Replay 2021", appleId: "pl.rp-4kkVtAOGN0L", isLive: false },
};

/** The playlist an address without one shows. */
export const DEFAULT_PLAYLIST: PlaylistId = "20tracks";

export const appleMusicUrl = (id: PlaylistId): string =>
  `https://music.apple.com/es/playlist/${id}/${playlists[id].appleId}`;

const HttpsUrl = Schema.String.check(Schema.isStartingWith("https://"));

export const PlaylistTrack = Schema.Struct({
  /** Its id in Apple Music. */
  songId: Schema.String,
  title: Schema.String,
  artist: Schema.String,
  album: Schema.NullOr(Schema.String),
  durationMs: Schema.Finite,
  url: HttpsUrl,
  artwork: HttpsUrl,
  spotifyUrl: Schema.NullOr(HttpsUrl),
});
export type PlaylistTrack = typeof PlaylistTrack.Type;

export const PlaylistTracks = Schema.Struct({
  /** When the tracks last changed. */
  fetchedAt: Schema.String,
  tracks: Schema.Array(PlaylistTrack),
});
export type PlaylistTracks = typeof PlaylistTracks.Type;

/**
 * Each playlist is a file the page fetches. Compiled in, a daily refresh would rename every
 * JavaScript file, and a page left open could not load its next section.
 */
export const playlistPath = (id: PlaylistId): string => `/playlists/${id}.json`;
