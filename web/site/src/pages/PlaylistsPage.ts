import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetNowPlaying, GetPlaylist } from "../data.ts";
import { SiteFooter } from "../Footer.ts";
import { DEFAULT_PLAYLIST, PlaylistId, appleMusicUrl, playlists } from "../playlists/catalog.ts";
import type { PlaylistTrack } from "../playlists/catalog.ts";
import { findPlayed } from "../playlists/now-playing.ts";
import type { NowPlaying } from "../playlists/now-playing.ts";
import { SiteRoute, hrefOf } from "../routes.ts";

/** One playlist's tracks, under what is playing now. The address names the playlist. */

const PlaylistsMessage = UiSchema.TaggedEnum({});
type PlaylistsMessage = typeof PlaylistsMessage.Type;
type H = Html.H<PlaylistsMessage>;

const newTab = { target: "_blank", rel: "noopener noreferrer" };

/** The same day for every visitor, so the browser's first render matches the server's. */
const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const lengthOf = (milliseconds: number): string => {
  const seconds = Math.round(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

const cover = (h: H, artwork: string | null, size: number) =>
  artwork === null
    ? h.span.class("playlist-cover")
    : h.img.class("playlist-cover").attrs({
        src: artwork,
        alt: "",
        width: String(size),
        height: String(size),
        loading: "lazy",
        decoding: "async",
      });

/** The track names itself; below the pane width that has room for them, its artist and album too. */
const columnsFor = (
  h: H,
  playing: PlaylistTrack | undefined,
): ReadonlyArray<LedgerColumn<PlaylistTrack, PlaylistsMessage>> => {
  const link = (track: PlaylistTrack, service: string, icon: string, href: string) =>
    h.a
      .key(service)
      .class("ui-icon-button playlist-service", icon)
      .attrs({
        href,
        ...newTab,
        title: service,
        "aria-label": `${track.title} by ${track.artist} on ${service}`,
      });
  return [
    {
      id: "track",
      heading: "Track",
      isRowHeader: true,
      className: "w-full max-w-0 @3xl:w-2/5",
      cell: (track) =>
        h.div
          .class("flex items-center gap-3")
          .children(
            cover(h, track.artwork, 44),
            h.div
              .class("min-w-0 flex-1")
              .children(
                h.div
                  .class("flex items-center gap-2")
                  .children(
                    h.span.class("truncate font-medium").children(track.title),
                    track === playing &&
                      h.span.class("ui-pill").attr("data-tone", "green").children("Playing"),
                  ),
                h.div
                  .class("truncate text-[0.8125rem] text-muted-foreground @3xl:hidden")
                  .children(
                    track.album === null ? track.artist : `${track.artist} · ${track.album}`,
                  ),
              ),
          ),
    },
    {
      id: "artist",
      heading: "Artist",
      className: "playlist-wide",
      cell: (track) => track.artist,
    },
    {
      id: "album",
      heading: "Album",
      className: "playlist-wide",
      cell: (track) => track.album ?? "—",
    },
    {
      id: "length",
      heading: "Length",
      align: "end",
      className: "text-muted-foreground @max-md:hidden",
      cell: (track) => lengthOf(track.durationMs),
    },
    {
      id: "links",
      heading: "Links",
      isHeadingHidden: true,
      cell: (track) =>
        h.div
          .class("flex gap-1")
          .children(
            link(track, "Apple Music", "playlist-apple", track.url),
            track.spotifyUrl !== null &&
              link(track, "Spotify", "playlist-spotify", track.spotifyUrl),
          ),
    },
  ];
};

/** Where the pane has no room for every full name, a Replay shows its year alone. */
const pickerLabel = (h: H, label: string) =>
  label.startsWith("Replay ")
    ? h.span.children(h.span.class("@max-4xl:sr-only").children("Replay "), label.slice(7))
    : label;

const statusLabels = { playing: "Now playing", recent: "Last played", unavailable: "Not playing" };

const nowPlayingView = (h: H, now: NowPlaying | undefined) => {
  const track = now?.track ?? null;
  const name =
    track === null
      ? []
      : [
          h.span.key("title").class("font-medium text-foreground").children(track.title),
          ` · ${track.artist}${track.album === null ? "" : ` · ${track.album}`}`,
        ];
  return h.section
    .class("playlist-now")
    .attr("aria-label", "Now playing")
    .children(
      h.span
        .class("ui-pill")
        .attr("data-tone", now?.status === "playing" ? "green" : "plain")
        .children(now === undefined ? "Listening…" : statusLabels[now.status]),
      track !== null && cover(h, track.artwork, 28),
      h.div
        .class("playlist-now-name")
        .children(
          track === null
            ? h.span.children(
                now === undefined
                  ? ""
                  : now.status === "unavailable"
                    ? "ListenBrainz isn’t answering"
                    : "Nothing played yet",
              )
            : track.url === null
              ? h.span.children(...name)
              : h.a.attrs({ href: track.url, ...newTab }).children(...name),
        ),
    );
};

export const PlaylistsPage = Html.component({
  name: "PlaylistsPage",
  props: Schema.Struct({
    list: Schema.optional(PlaylistId),
    /** Whether the page's tab is on screen. A hidden page stops asking what is playing. */
    isShown: Schema.Boolean,
  }),
  model: Schema.Struct({}),
  message: PlaylistsMessage,
  queries: {
    playlist: {
      query: GetPlaylist,
      args: ({ props }) => ({ id: props.list ?? DEFAULT_PLAYLIST }),
      // Another playlist's tracks must not show under this one's name.
      dropPrevious: true,
    },
    nowPlaying: {
      query: GetNowPlaying,
      args: ({ props }) => (props.isShown ? {} : undefined),
    },
  },
}).make({
  init: () => ({}),
  update: {},
  view: (h) => {
    const shown = h.props.list ?? DEFAULT_PLAYLIST;
    const { label, isLive } = playlists[shown];
    const { playlist } = h.queries;
    const found = Option.getOrUndefined(AsyncResult.value(playlist));
    const now = Option.getOrUndefined(AsyncResult.value(h.queries.nowPlaying));
    const tracks = found?.tracks ?? [];
    const playing =
      now?.status === "playing" && now.track !== null ? findPlayed(tracks, now.track) : undefined;
    return h.div.class("flex h-full min-h-0 flex-col").children(
      h.header
        .class("flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-3 py-2")
        .children(
          h.h1.class("sr-only").children(`Playlists: ${label}`),
          h.nav
            .class("site-segments playlist-picker")
            .attr("aria-label", "Playlists")
            .children(
              PlaylistId.literals.map((id) =>
                h.a
                  .key(id)
                  .class("ui-segment")
                  .attrs({
                    href: hrefOf(
                      SiteRoute.Playlists({
                        search: { list: id === DEFAULT_PLAYLIST ? undefined : id },
                      }),
                    ),
                    "aria-current": id === shown ? "page" : undefined,
                  })
                  .children(pickerLabel(h, playlists[id].label)),
              ),
            ),
          h.p
            .class("text-xs text-muted-foreground tabular-nums @4xl:ml-auto")
            .children(
              found === undefined
                ? ""
                : `${tracks.length} tracks${isLive ? `, updated ${day.format(new Date(found.fetchedAt))}` : ""} · `,
              h.a.attrs({ href: appleMusicUrl(shown), ...newTab }).children("Apple Music"),
            ),
        ),
      nowPlayingView(h, now),
      // Keyed, so another playlist starts at its first track.
      h.div
        .key(shown)
        .class("site-scroll")
        .children(
          Ledger<PlaylistTrack, PlaylistsMessage, string>(h, {
            label,
            columns: columnsFor(h, playing),
            rows: tracks,
            rowId: (track) => track.songId,
            rowClass: (track) => (track === playing ? "playlist-playing" : undefined),
            empty: AsyncResult.isFailure(playlist)
              ? "This playlist didn’t load. Reload to try again."
              : "Loading…",
            className: "playlist-tracks",
          }),
          SiteFooter(h),
        ),
    );
  },
});
