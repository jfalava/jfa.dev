import { secretFromBinding } from "@jfa.dev/common/secrets";
import { createServerFn } from "@tanstack/react-start";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { NOW_PLAYING_FRESH_GRACE_MS } from "../lib/now-playing-timing";

/** Public ListenBrainz account whose listens the bar shows. */
const LISTENBRAINZ_USER = "jfalava";

const listenbrainzEnvSchema = Schema.Struct({
  LISTENBRAINZ_TOKEN: Schema.optional(secretFromBinding),
});

const listenSchema = Schema.Struct({
  listened_at: Schema.optional(Schema.Finite),
  track_metadata: Schema.Struct({
    track_name: Schema.String,
    artist_name: Schema.String,
    release_name: Schema.optional(Schema.NullOr(Schema.String)),
    additional_info: Schema.optional(
      Schema.NullOr(Schema.Struct({ origin_url: Schema.optional(Schema.NullOr(Schema.String)) })),
    ),
    // Filled in asynchronously by ListenBrainz; missing on playing-now and fresh listens.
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

const listensResponseSchema = Schema.Struct({
  payload: Schema.Struct({ listens: Schema.Array(listenSchema) }),
});

const errorResponseSchema = Schema.Struct({ error: Schema.String });

type Listen = Schema.Schema.Type<typeof listenSchema>;

export type NowPlayingTrack = {
  title: string;
  artist: string;
  album: string;
  url: string | null;
  image: string | null;
};

export type NowPlayingResult =
  | { status: "playing"; track: NowPlayingTrack }
  | { status: "recent"; track: NowPlayingTrack | null; playedAt: string | null }
  | { status: "unavailable"; reason: string };

function toTrack({ track_metadata: track }: Listen): NowPlayingTrack {
  const mapping = track.mbid_mapping;
  const image =
    mapping?.caa_release_mbid && mapping.caa_id
      ? `https://coverartarchive.org/release/${mapping.caa_release_mbid}/${mapping.caa_id}-250.jpg`
      : null;
  const url =
    track.additional_info?.origin_url ||
    (mapping?.recording_mbid
      ? `https://musicbrainz.org/recording/${mapping.recording_mbid}`
      : null);
  return {
    title: track.track_name,
    artist: track.artist_name,
    album: track.release_name ?? "",
    url,
    image,
  };
}

/**
 * Reads the `LISTENBRAINZ_TOKEN` Secrets Store binding. Reads are public, but
 * anonymous calls share Cloudflare egress IPs and ListenBrainz's per-IP rate
 * limit; a token gets the account's own budget. Outside workerd it is empty.
 */
async function readListenbrainzToken(): Promise<string> {
  try {
    // @vite-ignore — `cloudflare:workers` only exists in workerd.
    const { env } = await import("cloudflare:workers");
    // Secrets Store keys are not declared on `Env`; the schema is the
    // narrowing boundary and strips every other binding.
    const { LISTENBRAINZ_TOKEN } = await Schema.decodePromise(listenbrainzEnvSchema)(env);
    return LISTENBRAINZ_TOKEN ?? "";
  } catch {
    return "";
  }
}

async function fetchLatestListen(
  endpoint: "playing-now" | "listens?count=1",
  token: string,
): Promise<{ ok: true; listen: Listen | undefined } | { ok: false; reason: string }> {
  const headers = new Headers({ "User-Agent": "jfa.dev/playlists now-playing" });
  if (token.length > 0) {
    headers.set("Authorization", `Token ${token}`);
  }
  const response = await fetch(
    `https://api.listenbrainz.org/1/user/${LISTENBRAINZ_USER}/${endpoint}`,
    { headers },
  );
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = Schema.decodeUnknownResult(errorResponseSchema)(body);
    const detail = Result.isSuccess(error) ? `: ${error.success.error}` : "";
    return { ok: false, reason: `ListenBrainz ${response.status}${detail}` };
  }

  const parsed = Schema.decodeUnknownResult(listensResponseSchema)(body);
  if (Result.isFailure(parsed)) {
    return { ok: false, reason: "ListenBrainz returned unexpected shape" };
  }
  return { ok: true, listen: parsed.success.payload.listens[0] };
}

export const getNowPlaying = createServerFn({ method: "GET" }).handler(
  async (): Promise<NowPlayingResult> => {
    const token = await readListenbrainzToken();
    const playingNow = await fetchLatestListen("playing-now", token);
    if (!playingNow.ok) {
      return { status: "unavailable", reason: playingNow.reason };
    }
    if (playingNow.listen !== undefined) {
      return { status: "playing", track: toTrack(playingNow.listen) };
    }

    const latest = await fetchLatestListen("listens?count=1", token);
    if (!latest.ok) {
      return { status: "unavailable", reason: latest.reason };
    }
    if (latest.listen === undefined) {
      return { status: "recent", track: null, playedAt: null };
    }

    const playedAtMs =
      latest.listen.listened_at === undefined ? null : latest.listen.listened_at * 1000;

    // Prefer false positives: a just-submitted listen has often dropped out of
    // playing-now already — still report it as playing within the grace window.
    if (playedAtMs !== null && Date.now() - playedAtMs <= NOW_PLAYING_FRESH_GRACE_MS) {
      return { status: "playing", track: toTrack(latest.listen) };
    }

    return {
      status: "recent",
      track: toTrack(latest.listen),
      playedAt: playedAtMs === null ? null : new Date(playedAtMs).toISOString(),
    };
  },
);
