import { secretFromBinding } from "@jfa.dev/common/secrets";
import { Schema } from "effect";

import { PlaylistId, PlaylistTracks, playlistPath } from "./catalog.ts";
import type { PlaylistTrack } from "./catalog.ts";
import { GRACE_MS, findPlayed } from "./now-playing.ts";
import type { NowPlaying, NowPlayingTrack } from "./now-playing.ts";

/** Reads what the owner is playing from ListenBrainz, for `/api/now-playing`. */

const USER_API = "https://api.listenbrainz.org/1/user/jfalava";

const Listen = Schema.Struct({
  listened_at: Schema.optional(Schema.Finite),
  track_metadata: Schema.Struct({
    track_name: Schema.String,
    artist_name: Schema.String,
    release_name: Schema.optional(Schema.NullOr(Schema.String)),
    additional_info: Schema.optional(
      Schema.NullOr(Schema.Struct({ origin_url: Schema.optional(Schema.NullOr(Schema.String)) })),
    ),
    // ListenBrainz fills this in later: a playing track and a fresh listen come without it.
    mbid_mapping: Schema.optional(
      Schema.NullOr(
        Schema.Struct({
          recording_mbid: Schema.optional(Schema.NullOr(Schema.String)),
          caa_id: Schema.optional(Schema.NullOr(Schema.Finite)),
          caa_release_mbid: Schema.optional(Schema.NullOr(Schema.String)),
        }),
      ),
    ),
  }),
});
type Listen = typeof Listen.Type;

const Listens = Schema.Struct({ payload: Schema.Struct({ listens: Schema.Array(Listen) }) });

const readListen = async (
  endpoint: "playing-now" | "listens?count=1",
  token: string,
): Promise<Listen | undefined> => {
  const headers = new Headers({ "User-Agent": "jfa.dev/playlists now-playing" });
  // Without a token the Worker shares Cloudflare's addresses' rate limit.
  if (token !== "") {
    headers.set("Authorization", `Token ${token}`);
  }
  const response = await fetch(`${USER_API}/${endpoint}`, { headers });
  if (!response.ok) {
    throw new Error(`ListenBrainz answered ${response.status} for ${endpoint}`);
  }
  return Schema.decodeUnknownSync(Listens)(await response.json()).payload.listens[0];
};

/** Every playlist's tracks, read once: the files only change with a deploy. */
let catalogue: ReadonlyArray<PlaylistTrack> | undefined;

const readCatalogue = async (assets: Fetcher, origin: string) => {
  if (catalogue === undefined) {
    const files = await Promise.all(
      PlaylistId.literals.map(async (id) => {
        const response = await assets.fetch(new URL(playlistPath(id), origin));
        return Schema.decodeUnknownSync(PlaylistTracks)(await response.json()).tracks;
      }),
    );
    catalogue = files.flat();
  }
  return catalogue;
};

/** The listen as the page shows it. A track of the playlists brings its cover and Apple's link. */
const toTrack = (
  { track_metadata: listen }: Listen,
  tracks: ReadonlyArray<PlaylistTrack>,
): NowPlayingTrack => {
  const named = { title: listen.track_name, artist: listen.artist_name };
  const known = findPlayed(tracks, named);
  const mapping = listen.mbid_mapping;
  const cover =
    mapping?.caa_release_mbid && mapping.caa_id
      ? `https://coverartarchive.org/release/${mapping.caa_release_mbid}/${mapping.caa_id}-250.jpg`
      : null;
  const recording = mapping?.recording_mbid
    ? `https://musicbrainz.org/recording/${mapping.recording_mbid}`
    : null;
  return {
    ...named,
    album: known?.album ?? (listen.release_name || null),
    url: known?.url ?? (listen.additional_info?.origin_url || recording),
    artwork: known?.artwork ?? cover,
  };
};

export const readNowPlaying = async (
  assets: Fetcher,
  origin: string,
  tokenBinding: unknown,
): Promise<NowPlaying> => {
  const readAt = Date.now();
  try {
    const token =
      tokenBinding === undefined
        ? ""
        : await Schema.decodeUnknownPromise(secretFromBinding)(tokenBinding);
    const tracks = await readCatalogue(assets, origin);
    // ListenBrainz can take seconds to answer, so both are asked at once.
    const [playing, latest] = await Promise.all([
      readListen("playing-now", token),
      readListen("listens?count=1", token),
    ]);
    if (playing !== undefined) {
      return { status: "playing", track: toTrack(playing, tracks), readAt };
    }
    if (latest === undefined) {
      return { status: "recent", track: null, readAt };
    }
    // A listen just submitted has often left `playing-now` already.
    const isFresh =
      latest.listened_at !== undefined && readAt - latest.listened_at * 1000 <= GRACE_MS;
    return { status: isFresh ? "playing" : "recent", track: toTrack(latest, tracks), readAt };
  } catch (error) {
    // oxlint-disable-next-line eslint/no-console -- Workers Logs collects console output; this records why the page shows no track.
    console.warn("What is playing could not be read", error);
    return { status: "unavailable", track: null, readAt };
  }
};
