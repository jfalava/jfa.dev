import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { allPlaylistTracks } from "@/data/playlists";
import { useNowPlaying } from "@/features/music/hooks/use-now-playing";
import { isNowPlayingMatch } from "@/features/music/lib/match";
import { cn } from "@/lib/utils";

/** Pan speed in px/s; the pauses at each end add to the cycle length. */
const MARQUEE_SPEED_PX_PER_S = 30;

/**
 * Single line that pans left to show its overflowing end, pauses, and pans back.
 * Static when the text fits; scrollable by hand instead under reduced motion.
 */
function Marquee({ children }: { children: ReactNode }) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const contentRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) {
      return undefined;
    }
    const measure = () => setOverflow(Math.max(0, content.scrollWidth - viewport.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  // The pan takes 70% of the keyframes; the other 30% is the pause at each end.
  // SAFETY: React passes `--*` custom properties through to the DOM; CSSProperties just doesn't list them.
  const style = {
    "--marquee-shift": `-${overflow}px`,
    "--marquee-duration": `${Math.max(3, overflow / MARQUEE_SPEED_PX_PER_S / 0.7)}s`,
  } as CSSProperties;

  return (
    <span ref={viewportRef} className="now-playing-marquee">
      <span
        ref={contentRef}
        data-overflowing={overflow > 0 || undefined}
        style={overflow > 0 ? style : undefined}
      >
        {children}
      </span>
    </span>
  );
}

/**
 * Sticky Last.fm strip that mirrors `SiteHeader` gutters and branding width.
 * Status comes from the Last.fm ping with sticky "playing" grace — no fake progress bar.
 */
export function NowPlayingBar() {
  const { data: nowPlaying, isLoading } = useNowPlaying();

  // SAFETY: status narrows the discriminated union `NowPlayingResult`; cast is the idiomatic way to extract the branch.
  const status = nowPlaying?.status;
  const activeTrack =
    // SAFETY: narrowed by `status === "playing"` discriminated union check
    status === "playing"
      ? (nowPlaying as Extract<NonNullable<typeof nowPlaying>, { status: "playing" }>).track
      : null;
  const recentTrack =
    // SAFETY: narrowed by `status === "recent"` discriminated union check
    status === "recent"
      ? (nowPlaying as Extract<NonNullable<typeof nowPlaying>, { status: "recent" }>).track
      : null;

  const catalogue = allPlaylistTracks();
  const matched = activeTrack
    ? (catalogue.find((t) => isNowPlayingMatch(t, activeTrack)) ?? null)
    : recentTrack
      ? (catalogue.find((t) => isNowPlayingMatch(t, recentTrack)) ?? null)
      : null;

  const displayTitle = activeTrack?.title ?? recentTrack?.title ?? null;
  const displayArtist = activeTrack?.artist ?? recentTrack?.artist ?? null;
  const displayAlbum = matched?.album ?? activeTrack?.album ?? recentTrack?.album ?? null;
  const artwork = matched?.artwork ?? activeTrack?.image ?? recentTrack?.image ?? null;
  const trackUrl = matched?.url ?? activeTrack?.url ?? recentTrack?.url ?? null;
  const isPlaying = status === "playing" && activeTrack !== null;
  const TitleLink = trackUrl ? "a" : "span";

  // Opaque tint (mix with background, not transparent) so sticky scroll never shows through.
  // Scoped to the central column only — gutters stay plain `bg-background` on the aside.
  const playingColumn =
    isPlaying && "bg-[color-mix(in_oklab,var(--success)_12%,var(--background))]";

  return (
    <aside
      aria-label="Now playing"
      data-state={isPlaying ? "selected" : undefined}
      className="now-playing-bar sticky top-11 z-20 shrink-0 bg-background"
    >
      {/* Borders + paint stay on the playlist column only — no full-bleed wash past the sides. */}
      <div className={cn("app-frame h-11 border-b bg-background", playingColumn)}>
        <div className="relative flex h-full items-center justify-between gap-3 overflow-hidden header-gutters sm:gap-6 lg:gap-8">
          {/* Mobile: badge left, track right. sm..2xl: label left, track flush right.
              2xl+: the content shell becomes a bounded center column (side gutters
              visible), so the track centers on the column's true middle. */}
          <div className="flex min-w-0 shrink-0 items-center gap-1">
            <span className="hidden size-8 shrink-0 sm:inline-flex" aria-hidden />
            <div className="flex min-w-0 items-center gap-2 sm:w-84 md:w-120 lg:w-xl">
              <span
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  isPlaying
                    ? "animate-pulse bg-success"
                    : displayTitle
                      ? "bg-muted-foreground/40"
                      : "bg-muted-foreground/30",
                )}
                aria-hidden
              />
              <span
                className={cn(
                  "text-xs font-medium",
                  isPlaying ? "text-success" : "text-muted-foreground",
                )}
              >
                {isLoading && !nowPlaying
                  ? "Listening..."
                  : isPlaying
                    ? "Now playing"
                    : displayTitle
                      ? "Last played"
                      : "Last.fm"}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-end 2xl:absolute 2xl:inset-y-0 2xl:left-1/2 2xl:w-max 2xl:max-w-[calc(100%-24rem)] 2xl:-translate-x-1/2">
            {isLoading && !nowPlaying ? (
              <div className="flex max-w-full min-w-0 items-center gap-2 sm:gap-3">
                <div className="size-7 shrink-0 animate-pulse rounded-md bg-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="h-2.5 w-48 max-w-full animate-pulse rounded bg-muted sm:hidden" />
                  <div className="hidden space-y-1 sm:block">
                    <div className="h-2.5 w-56 max-w-full animate-pulse rounded bg-muted" />
                    <div className="h-2 w-40 max-w-[70%] animate-pulse rounded bg-muted" />
                  </div>
                </div>
              </div>
            ) : !displayTitle ? (
              <span className="truncate text-xs text-muted-foreground">
                Not scrobbling anything atm
              </span>
            ) : (
              <div className="flex max-w-full min-w-0 items-center gap-2 sm:gap-3">
                {artwork ? (
                  <TitleLink
                    {...(trackUrl ? { href: trackUrl, target: "_blank", rel: "noreferrer" } : {})}
                    className="block size-7 shrink-0 overflow-hidden rounded-md border bg-muted no-underline"
                    aria-label={displayTitle ? `${displayTitle} on Last.fm` : undefined}
                  >
                    <img
                      src={artwork}
                      alt=""
                      width={28}
                      height={28}
                      loading="lazy"
                      decoding="async"
                      className="aspect-square size-full object-cover"
                    />
                  </TitleLink>
                ) : (
                  <div className="size-7 shrink-0 rounded-md border bg-muted" aria-hidden />
                )}

                <div className="min-w-0 flex-1">
                  {/* Mobile: one line that pans back and forth so the whole track, artist and album are readable. */}
                  <TitleLink
                    {...(trackUrl ? { href: trackUrl, target: "_blank", rel: "noreferrer" } : {})}
                    className="block text-sm leading-5 font-semibold text-foreground sm:hidden"
                  >
                    <Marquee>
                      {displayTitle}
                      <span className="font-normal text-muted-foreground">
                        {displayArtist ? ` · ${displayArtist}` : ""}
                        {displayAlbum ? ` · ${displayAlbum}` : ""}
                      </span>
                    </Marquee>
                  </TitleLink>
                  <TitleLink
                    {...(trackUrl ? { href: trackUrl, target: "_blank", rel: "noreferrer" } : {})}
                    className="hidden truncate text-sm leading-none font-semibold text-foreground sm:block"
                  >
                    {displayTitle}
                  </TitleLink>
                  <div className="mt-0.5 hidden truncate text-xs leading-none text-muted-foreground sm:block">
                    {displayArtist}
                    {displayAlbum ? ` · ${displayAlbum}` : ""}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
