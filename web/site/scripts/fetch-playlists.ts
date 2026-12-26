#!/usr/bin/env bun
// oxlint-disable no-console -- CLI script: progress and failures are reported on stdout/stderr.
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { Schema } from "effect";

import {
  PlaylistId,
  PlaylistTracks,
  appleMusicUrl,
  playlistPath,
  playlists,
} from "../src/playlists/catalog.ts";
import type { PlaylistTrack } from "../src/playlists/catalog.ts";

/**
 * Writes each playlist's tracks to `public/playlists/<id>.json`, from Apple Music with links
 * from Spotify.
 *
 *   bun run fetch:playlists               # the playlists that still change
 *   bun run fetch:playlists replay-2026   # these playlists
 */

/** Covers show at 44 pixels, so this is sharp on a phone's screen too. */
const COVER_SIZE = "132x132bb.jpg";

type SpotifyMatch = { spotifyUrl: string | null };

async function fetchHtml(sourceUrl: string): Promise<string> {
  const res = await fetch(sourceUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    },
  });
  if (!res.ok) {
    throw new Error(`Apple HTML fetch failed: ${res.status} ${res.statusText}`);
  }
  return res.text();
}

// Apple's serialized-server-data is untrusted. These schemas cover only the fields
// `parseTracks` reads; other sections and items stay `Unknown`.
const lockupLinkSchema = Schema.Struct({ title: Schema.optional(Schema.String) });

const trackLockupSchema = Schema.Struct({
  title: Schema.String,
  tertiaryLinks: Schema.Array(lockupLinkSchema),
  duration: Schema.Finite,
  contentDescriptor: Schema.Struct({
    identifiers: Schema.Struct({ storeAdamID: Schema.String }),
    url: Schema.String,
  }),
  artwork: Schema.Struct({ dictionary: Schema.Struct({ url: Schema.String }) }),
  subtitleLinks: Schema.Array(lockupLinkSchema),
});

const serializedSectionSchema = Schema.Struct({
  id: Schema.String,
  itemKind: Schema.optional(Schema.String),
  items: Schema.Array(Schema.Unknown),
});

const serializedRootSchema = Schema.Struct({ data: Schema.Array(Schema.Unknown) });

const serializedPageSchema = Schema.Struct({
  data: Schema.Struct({ sections: Schema.Array(serializedSectionSchema) }),
});

type SerializedRoot = Schema.Schema.Type<typeof serializedRootSchema>;

function extractSerializedServerData(html: string): SerializedRoot {
  const re = /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/;
  const json = re.exec(html)?.[1];
  if (json === undefined) {
    throw new Error("serialized-server-data script tag not found");
  }
  return Schema.decodeUnknownSync(serializedRootSchema)(JSON.parse(json));
}

type AppleTrack = Omit<PlaylistTrack, "spotifyUrl">;

function parseTracks(root: SerializedRoot): ReadonlyArray<AppleTrack> {
  const firstData = root.data[0];
  if (firstData === undefined) {
    throw new Error("unexpected serialized-server-data shape: missing data[0].data");
  }
  const page = Schema.decodeUnknownSync(serializedPageSchema)(firstData).data;
  const trackSection = page.sections.find(
    (s) => s.itemKind === "trackLockup" || s.id.startsWith("track-list"),
  );
  if (!trackSection) {
    throw new Error("track-list section not found");
  }
  return Schema.decodeUnknownSync(Schema.Array(trackLockupSchema))(trackSection.items).map((t) => ({
    songId: t.contentDescriptor.identifiers.storeAdamID,
    title: t.title,
    artist: t.subtitleLinks[0]?.title ?? "Unknown",
    album: t.tertiaryLinks[0]?.title ?? null,
    durationMs: t.duration,
    url: t.contentDescriptor.url,
    artwork: t.artwork.dictionary.url.replace("{w}x{h}bb.{f}", COVER_SIZE),
  }));
}

function spotifyNorm(value: string): string {
  const withoutParens = value.replaceAll(/\s*\([^)]*\)/g, "");
  const withoutBrackets = withoutParens.replaceAll(/\s*\[[^\]]*\]/g, "");
  return withoutBrackets
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .replaceAll(/[-‐‑‒–—―]+/gu, " ")
    .trim()
    .replaceAll(/\s+/gu, " ");
}

// --- Anonymous Web-Player flow (no app creds, works greyed-out like open.spotify.com) ---
// Based on https://code.rifkyshre.biz.id/snippets/spotify-search — uses TOTP + clienttoken
// which is how the web player gets a token without user login or premium app.
const SPOTIFY_TOTP_SECRET = "376136387538459893883312310911992847112448894410210511297108";
const SPOTIFY_TOTP_VERSION = 61;
const SPOTIFY_APP_VERSION = "1.2.92.50.g97692e81";
const SPOTIFY_PARTNER_HASHES = [
  "eff59fa0a3d026b88b56fddbcf4bdfa16a186b8175a5c1a358c072e053c2e5b0",
  "21b3fe49546912ba782db5c47e9ef5a7dbd20329520ba0c7d0fcfadee671d24e",
] as const;
const SPOTIFY_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36";

function totp(tsMs: number): string {
  const counter = Math.floor(tsMs / 1000 / 30);
  const counterBytes = new Uint8Array(8);
  const counterView = new DataView(counterBytes.buffer);
  // DataView writes big-endian by default, like Buffer#writeBigInt64BE.
  counterView.setBigInt64(0, BigInt(counter));
  // A string key is hashed as its UTF-8 bytes.
  const digest = createHmac("sha1", SPOTIFY_TOTP_SECRET).update(counterBytes).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const code = (digest.readUInt32BE(offset) & 0x7f_ff_ff_ff) % 1_000_000;
  return String(code).padStart(6, "0");
}

type SpotifyWebAuth = {
  accessToken: string;
  clientToken: string;
  expiresAtMs: number;
};

async function getSpotifyWebAuth(): Promise<SpotifyWebAuth> {
  const baseHeaders = {
    referer: "https://open.spotify.com/",
    origin: "https://open.spotify.com",
    "user-agent": SPOTIFY_UA,
    "accept-language": "en",
  };
  const requestToken = () => {
    const code = totp(Date.now());
    const params = new URLSearchParams({
      reason: "init",
      productType: "web-player",
      totp: code,
      totpServer: code,
      totpVer: String(SPOTIFY_TOTP_VERSION),
    });
    return fetch(`https://open.spotify.com/api/token?${params.toString()}`, {
      headers: baseHeaders,
    });
  };
  let tokenRes = await requestToken();
  // Spotify now and then refuses a build server with an empty 406. A wrong code is a 400, which
  // another try would not change.
  for (const wait of [2000, 8000]) {
    if (tokenRes.status !== 406) {
      break;
    }
    console.warn(`⚠️  Spotify refused the token request (406); trying again in ${wait / 1000} s`);
    await sleep(wait);
    tokenRes = await requestToken();
  }
  if (!tokenRes.ok) {
    const body = await tokenRes.text().catch(() => "");
    throw new Error(`Spotify web token failed: ${tokenRes.status} ${body.slice(0, 400)}`);
  }
  const tokenJson = await tokenRes.json<{
    accessToken: string;
    clientId: string;
    accessTokenExpirationTimestampMs?: number;
  }>();
  if (!tokenJson.accessToken || !tokenJson.clientId) {
    throw new Error("Spotify web token missing accessToken/clientId");
  }
  const clientRes = await fetch("https://clienttoken.spotify.com/v1/clienttoken", {
    method: "POST",
    headers: {
      ...baseHeaders,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      client_data: {
        client_version: SPOTIFY_APP_VERSION,
        client_id: tokenJson.clientId,
        js_sdk_data: {
          device_brand: "unknown",
          device_model: "unknown",
          os: "windows",
          os_version: "NT 10.0",
          device_id: randomUUID(),
          device_type: "computer",
        },
      },
    }),
  });
  if (!clientRes.ok) {
    const body = await clientRes.text().catch(() => "");
    throw new Error(`Spotify clienttoken failed: ${clientRes.status} ${body.slice(0, 400)}`);
  }
  const clientJson = await clientRes.json<{
    granted_token?: { token: string };
  }>();
  const clientToken = clientJson.granted_token?.token;
  if (!clientToken) {
    throw new Error("Spotify clienttoken missing granted_token.token");
  }
  return {
    accessToken: tokenJson.accessToken,
    clientToken,
    expiresAtMs: tokenJson.accessTokenExpirationTimestampMs ?? Date.now() + 3_000_000,
  };
}

type PartnerSearchResult = {
  /** PersistedQueryNotFound comes back as 200 with this array. */
  errors?: Array<{ message?: string }>;
  data?: {
    searchV2?: {
      tracksV2?: {
        items: Array<{
          item?: {
            data?: {
              uri: string;
              name: string;
              artists?: { items: Array<{ profile?: { name?: string } }> };
            };
          };
        }>;
      };
    };
  };
} | null;

function spotifyBaseTitle(value: string): string {
  // "How Soon Is Now - Dirty South Remix" -> "How Soon Is Now"
  const dash = value.split(/\s-\s/)[0] ?? value;
  return dash.trim();
}

function scoreSpotifyMatch(wantTitle: string, wantStripped: string, gotName: string): number {
  const got = spotifyNorm(gotName);
  const gotBase = spotifyNorm(spotifyBaseTitle(gotName));
  if (got === wantTitle || got === wantStripped) {
    return 2;
  }
  if (gotBase === wantTitle || gotBase === wantStripped) {
    return 1;
  }
  if (got.includes(wantTitle) || wantTitle.includes(got)) {
    return 0;
  }
  if (gotBase.includes(wantTitle) || wantTitle.includes(gotBase)) {
    return 0;
  }
  return -1;
}

async function enrichWithSpotify(
  tracks: ReadonlyArray<AppleTrack>,
  initialAuth: SpotifyWebAuth,
): Promise<Map<string, SpotifyMatch>> {
  let auth = initialAuth;
  const baseHeaders = {
    referer: "https://open.spotify.com/",
    origin: "https://open.spotify.com",
    "user-agent": SPOTIFY_UA,
    "accept-language": "en",
  };

  async function partnerSearch(searchTerm: string, hash: string): Promise<PartnerSearchResult> {
    const params = new URLSearchParams({
      operationName: "searchDesktop",
      variables: JSON.stringify({
        searchTerm,
        offset: 0,
        limit: 5,
        numberOfTopResults: 5,
        includeAudiobooks: false,
      }),
      extensions: JSON.stringify({
        persistedQuery: { version: 1, sha256Hash: hash },
      }),
    });
    const url = `https://api-partner.spotify.com/pathfinder/v1/query?${params.toString()}`;
    const doFetch = async (): Promise<Response> =>
      fetch(url, {
        headers: {
          ...baseHeaders,
          accept: "application/json",
          "app-platform": "WebPlayer",
          authorization: `Bearer ${auth.accessToken}`,
          "client-token": auth.clientToken,
          "spotify-app-version": SPOTIFY_APP_VERSION,
        },
      });
    let res = await doFetch();
    if (res.status === 401) {
      // Token expired — refresh once via TOTP.
      auth = await getSpotifyWebAuth();
      res = await doFetch();
    }
    if (res.status === 429) {
      await sleep(1800);
      res = await doFetch();
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Spotify partner search ${res.status} for "${searchTerm}": ${body.slice(0, 300)}`,
      );
    }
    const json = await res.json<PartnerSearchResult>();
    // PersistedQueryNotFound is returned as 200 with errors array — bubble as throw to try next hash.
    if (json?.errors?.length) {
      const msg = JSON.stringify(json.errors).slice(0, 300);
      throw new Error(`Spotify partner errors for "${searchTerm}": ${msg}`);
    }
    return json;
  }

  const map = new Map<string, SpotifyMatch>();
  for (const t of tracks) {
    const strippedTitle = t.title.replaceAll(/\s*\([^)]*\)/g, "").trim();
    const wantTitle = spotifyNorm(t.title);
    const wantStripped = spotifyNorm(strippedTitle);
    const candidates = Array.from(
      new Set(
        [`${t.title} ${t.artist}`, `${strippedTitle} ${t.artist}`, t.title, strippedTitle].flatMap(
          (s) => {
            const trimmed = s.trim();
            return trimmed ? [trimmed] : [];
          },
        ),
      ),
    );

    let bestMatch: SpotifyMatch | null = null;
    let bestScore = -1;
    let foundExact = false;

    for (const term of candidates) {
      if (foundExact) {
        break;
      }
      for (const hash of SPOTIFY_PARTNER_HASHES) {
        let json: PartnerSearchResult;
        try {
          json = await partnerSearch(term, hash);
        } catch {
          continue;
        }
        const items = json?.data?.searchV2?.tracksV2?.items ?? [];
        for (const it of items) {
          const data = it.item?.data;
          if (!data?.uri || !data?.name) {
            continue;
          }
          const score = scoreSpotifyMatch(wantTitle, wantStripped, data.name);
          if (score < 0) {
            continue;
          }
          if (score > bestScore) {
            const id = data.uri.split(":")[2] ?? null;
            bestScore = score;
            bestMatch = {
              spotifyUrl: id ? `https://open.spotify.com/track/${id}` : null,
            };
            if (score === 2) {
              foundExact = true;
              break;
            }
          }
        }
        if (foundExact) {
          break;
        }
        // Small pause between hashes for same term.
        await sleep(90);
      }
      // Between candidate terms.
      await sleep(180);
      if (foundExact) {
        break;
      }
    }

    map.set(t.songId, bestMatch ?? { spotifyUrl: null });
    // Be nice to Spotify — 20 tracks overall stays well under partner limits.
    await sleep(220);
  }
  return map;
}

const readPrevious = (path: string): PlaylistTracks | undefined =>
  existsSync(path)
    ? Schema.decodeUnknownSync(PlaylistTracks)(JSON.parse(readFileSync(path, "utf8")))
    : undefined;

async function fetchPlaylist(id: PlaylistId, spotifyAuth: SpotifyWebAuth | null): Promise<void> {
  const path = resolve(import.meta.dirname, `../public${playlistPath(id)}`);
  const previous = readPrevious(path);
  try {
    const base = parseTracks(extractSerializedServerData(await fetchHtml(appleMusicUrl(id))));
    const spotify =
      spotifyAuth === null
        ? new Map<string, SpotifyMatch>()
        : await enrichWithSpotify(base, spotifyAuth);
    // A failed Spotify search looks like "no match", so the last known link stays.
    const known = new Map(previous?.tracks.map((track) => [track.songId, track.spotifyUrl]));
    const { tracks } = Schema.decodeSync(PlaylistTracks)({
      fetchedAt: "",
      tracks: base.map((track) => ({
        ...track,
        spotifyUrl: spotify.get(track.songId)?.spotifyUrl ?? known.get(track.songId) ?? null,
      })),
    });
    if (tracks.length === 0) {
      throw new Error("Apple Music lists no tracks");
    }
    if (JSON.stringify(tracks) === JSON.stringify(previous?.tracks)) {
      console.log(`✅ [${id}] unchanged`);
      return;
    }
    const next: PlaylistTracks = { fetchedAt: new Date().toISOString(), tracks };
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
    const linked = tracks.filter((track) => track.spotifyUrl !== null).length;
    console.log(`✅ [${id}] wrote ${tracks.length} tracks, ${linked} on Spotify`);
  } catch (error) {
    if (previous === undefined) {
      throw error;
    }
    // A build must not fail because Apple is down: it ships the last known tracks.
    console.warn(`⚠️  [${id}] fetch failed, keeping the last tracks:`, error);
  }
}

const named = Schema.decodeUnknownSync(Schema.Array(PlaylistId))(process.argv.slice(2));
const ids = named.length > 0 ? named : PlaylistId.literals.filter((id) => playlists[id].isLive);

const spotifyAuth = await getSpotifyWebAuth().catch((error: unknown) => {
  console.warn("⚠️  Spotify auth failed; keeping the last known Spotify links", error);
  return null;
});
for (const id of ids) {
  await fetchPlaylist(id, spotifyAuth);
}
