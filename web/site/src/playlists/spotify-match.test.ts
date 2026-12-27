import { expect, test } from "bun:test";

import { scoreSpotifyMatch } from "./spotify-match.ts";

const spotify = (name: string, artists: ReadonlyArray<string>, totalMilliseconds: number) => ({
  uri: "spotify:track:id",
  name,
  artists: { items: artists.map((artist) => ({ profile: { name: artist } })) },
  duration: { totalMilliseconds },
});

const maniac = {
  title: "Maniac (feat. Yann Ligner)",
  artist: "Carpenter Brut",
  durationMs: 278_313,
};

test("another artist's song with the same title is no match, whatever its length", () => {
  expect(scoreSpotifyMatch(maniac, spotify("MANIAC", ["NAMBA69"], 174_322))).toBe(-1);
  expect(scoreSpotifyMatch(maniac, spotify("Maniac", ["NAMBA69"], 278_313))).toBe(-1);
  expect(
    scoreSpotifyMatch(maniac, spotify("Maniac", ["Carpenter Brut", "Yann Ligner"], 278_360)),
  ).toBe(2);
});

test("the length tells an artist's mixes of one song apart", () => {
  const edit = { title: "Outgrown (Edit)", artist: "George FitzGerald", durationMs: 258_750 };
  const artists = ["George FitzGerald", "Bonobo"];
  expect(scoreSpotifyMatch(edit, spotify("Outgrown", artists, 365_032))).toBe(-1);
  expect(scoreSpotifyMatch(edit, spotify("Outgrown - Edit", artists, 258_750))).toBe(1);
  expect(scoreSpotifyMatch(maniac, spotify("Maniac - Live", ["Carpenter Brut"], 297_386))).toBe(-1);
});

test("the services may write an artist and time a recording a little differently", () => {
  const bittersweet = {
    title: "Bittersweet (Jay’s Main Event)",
    artist: "Jay 'Sinister' Sealee",
    durationMs: 469_681,
  };
  const got = spotify("Bittersweet - The Main Event", ["Jay Sinister Sealee"], 469_733);
  expect(scoreSpotifyMatch(bittersweet, got)).toBe(1);
  const miyajima = { title: "Miyajima", artist: "George FitzGerald", durationMs: 98_387 };
  expect(scoreSpotifyMatch(miyajima, spotify("Miyajima", ["George FitzGerald"], 111_922))).toBe(2);
});
