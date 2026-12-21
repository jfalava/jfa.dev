import { describe, expect, test } from "bun:test";

import { findPlayed, hold } from "./now-playing.ts";
import type { NowPlaying } from "./now-playing.ts";

const reading = (status: NowPlaying["status"], title: string, readAt: number): NowPlaying => ({
  status,
  track: { title, artist: "Anoraak", album: null, url: null, artwork: null },
  readAt,
});

describe("hold", () => {
  test("keeps a track playing through missed readings, for a minute from the last one", () => {
    const playing = reading("playing", "We Lost", 1000);
    const held = hold(playing, reading("recent", "Before", 31_000));
    expect(held).toEqual(playing);
    expect(hold(held, reading("unavailable", "", 60_999))).toEqual(playing);
    const stopped = reading("recent", "We Lost", 61_000);
    expect(hold(held, stopped)).toEqual(stopped);
  });

  test("shows the next track at once, and never starts one that isn't playing", () => {
    const next = reading("playing", "Next", 2000);
    expect(hold(reading("playing", "We Lost", 1000), next)).toEqual(next);
    const recent = reading("recent", "We Lost", 2000);
    expect(hold(reading("recent", "We Lost", 1000), recent)).toEqual(recent);
    expect(hold(undefined, recent)).toEqual(recent);
  });
});

describe("findPlayed", () => {
  const tracks = [
    { title: "Halo", artist: "Beyoncé" },
    { title: "How Soon Is Now (Dirty South)", artist: "David Guetta" },
    { title: "Halo", artist: "Depeche Mode" },
  ];

  test("ignores accents, versions and extra artists", () => {
    expect(findPlayed(tracks, { title: "halo - 2011 Remaster", artist: "beyonce" })).toBe(
      tracks[0],
    );
    expect(
      findPlayed(tracks, { title: "How Soon Is Now", artist: "David Guetta, Dirty South" }),
    ).toBe(tracks[1]);
    // A dash alone is part of the name.
    expect(findPlayed(tracks, { title: "Halo - Years", artist: "Beyoncé" })).toBeUndefined();
  });

  test("tells two songs with one title apart by artist", () => {
    expect(findPlayed(tracks, { title: "Halo", artist: "Depeche Mode" })).toBe(tracks[2]);
    expect(findPlayed(tracks, { title: "Halo", artist: "Texas" })).toBeUndefined();
  });
});
