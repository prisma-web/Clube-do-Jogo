import test from "node:test";
import assert from "node:assert/strict";
import { trailerMatch, titleTokens } from "./trailer-match.mjs";

const ok = (title, names, options) => assert.ok(trailerMatch(title, names, options) > 0, title);
const no = (title, names, options) => assert.equal(trailerMatch(title, names, options), 0, title);

test("tokens: roman numerals, acronyms with dots and separators", () => {
  assert.deepEqual(titleTokens("S.T.A.L.K.E.R.: Shadow").map((t) => t.word), ["stalker", "shadow"]);
  assert.deepEqual(titleTokens("Final Fantasy IX – Trailer").map((t) => [t.word, t.separated]),
    [["final", true], ["fantasy", false], ["9", false], ["trailer", true]]);
  // Single-letter numerals stay letters: "Mega Man X" is not "Mega Man 10".
  assert.deepEqual(titleTokens("Mega Man X").map((t) => t.word), ["mega", "man", "x"]);
});

test("accepts the same game written differently", () => {
  ok("Fatal Frame 2: Crimson Butterfly - Trailer", ["Fatal Frame II: Crimson Butterfly"]);
  ok("God of War 2 - Trailer - PS2", ["God of War II"]);
  ok("GTA Vice City Official Trailer #2 (PS2)", ["Grand Theft Auto: Vice City"]);
  ok("Stalker: Shadow of Chernobyl Launch Trailer", ["S.T.A.L.K.E.R.: Shadow of Chernobyl"]);
  ok("Official Reveal Trailer | Call of Duty: Black Ops 2", ["Call of Duty: Black Ops II"]);
  ok("Legend of Zelda Ocarina of Time Trailer - 720p HD Quality", ["The Legend of Zelda: Ocarina of Time"]);
  ok("Halo 3 - First Announcement Trailer [HD] - E3 2006", ["Halo 3"]);
  ok("Tomb Raider 1 - Official PS1 trailer 1996", ["Tomb Raider"]);
  ok("Some Game (Trailer 7)", ["Some Game"]);
  ok("Marvel's Wolverine - Gameplay Trailer | PS5 Games", ["Wolverine"]);
  ok("The Last of Us Part II - PlayStation Experience 2016: Reveal Trailer | PS4", ["The Last of Us Part II"]);
  ok("Wii U - NES Remix Trailer", ["NES Remix"]);
  ok("Super Mario Bros 2 Commercial", ["Super Mario Bros. 2"]);
  ok("FINAL FANTASY XV - Reclaim Your Throne Trailer | PS4", ["Final Fantasy XV"]);
});

test("rejects sequels, subtitles, editions, DLC and fan content", () => {
  no("God of War II launch trailer", ["God of War"], { year: 2018 });
  no("God of War Ragnarök launch trailer", ["God of War"]);
  no("Tomb Raider: Legacy of Atlantis | Official Release Date Trailer", ["Tomb Raider"]);
  no("New Super Mario Bros. Wii trailer", ["Super Mario Bros."]);
  no("Final Fantasy VII Remake - Trailer", ["Final Fantasy VII"]);
  no("Lies of P: Complete Edition Announcement for Nintendo Switch 2", ["Lies of P"]);
  no("SONIC THE HEDGEHOG (Honest Game Trailers)", ["Sonic the Hedgehog"]);
  no("Silent Hill 2 Fan Trailer", ["Silent Hill 2"]);
  no("Halo Infinite trailer", ["Halo: Combat Evolved", "Halo"]);
  no("Mega Man 10 trailer", ["Mega Man X"]);
  no("Football Manager 2024 trailer", ["Football Manager"], { releaseYear: 2004 });
  no("Animal Crossing: New Horizons – Free Update – Announcement Trailer", ["Animal Crossing: New Horizons"]);
  no("Super Mario 64 - N64 Gameplay", ["Super Mario 64"]);
});

test("official pages may list a launch video without the word trailer", () => {
  ok("Return of the Obra Dinn - Available Now", ["Return of the Obra Dinn"], { official: true });
  no("Return of the Obra Dinn - Available Now", ["Return of the Obra Dinn"]);
});

test("a reviewed pick may be a named trailer or use the numbered short name", () => {
  const reviewed = { reviewed: true };
  no("ELDEN RING – Rise, Tarnished | Official Launch Trailer", ["Elden Ring"]);
  ok("ELDEN RING – Rise, Tarnished | Official Launch Trailer", ["Elden Ring"], reviewed);
  ok("UNCHARTED 2 - Cologne Trailer", ["Uncharted 2: Among Thieves"], reviewed);
  ok("Return of the Obra Dinn - Available Now", ["Return of the Obra Dinn"], reviewed);
  ok('Gears of War "Mad World" Official Trailer', ["Gears of War"], reviewed);
  no('Gears of War "Mad World" Official Trailer', ["Gears of War"]);
  ok("Fallout - 1 (1997) Game Trailer", ["Fallout"], { releaseYear: 1997 });
  no("Fallout 2 - Trailer", ["Fallout"], reviewed);
  ok("SEGA 3D Classics Series -- Sonic the Hedgehog 2 Official Trailer", ["Sonic the Hedgehog 2"]);
  // Still not a longplay, an intro, a sequel or a remake.
  no("Longplay of Metroid Prime [Old]", ["Metroid Prime"], reviewed);
  no("Shenmue II Intro (Dreamcast)", ["Shenmue II"], reviewed);
  no("Super Mario 64 - N64 Gameplay", ["Super Mario 64"], reviewed);
  no("Final Fantasy VII Remake - Trailer", ["Final Fantasy VII"], reviewed);
  no("The Legend of Zelda: The Wind Waker trailer", ["The Legend of Zelda: Ocarina of Time"], reviewed);
});

test("reviewed pick without the word trailer needs the publisher's channel", async () => {
  const { trailerScore } = await import("./media.mjs");
  const go = { title: "Pokémon Go", developers: ["Niantic"] };
  const video = { title: "Discover Pokémon in the Real World with Pokémon GO!", author_name: "The Official Pokémon YouTube channel" };
  assert.ok(trailerScore(video, go, { reviewed: true }) > 0);
  assert.equal(trailerScore(video, go, {}), 0);
  assert.equal(trailerScore({ ...video, author_name: "Some Fan" }, go, { reviewed: true }), 0);
  assert.equal(trailerScore({ title: "Pokémon GO longplay part 1", author_name: "Pokémon" }, go, { reviewed: true }), 0);
});

test("real reviewed picks the first policy refused", () => {
  const reviewed = { reviewed: true };
  // A one-word title is not a "short alias" just because a long alias exists.
  ok("Fable - 2004 Xbox Trailer [High Quality]", ["Fable", "Fable: The Lost Chapters and more"], { releaseYear: 2004 });
  ok("Half-Life 2: Episode 2 - Trailer (720p)", ["Half-Life 2: Episode Two"]);
  ok("Fire Emblem: Shadow Dragon & the Blade of Light - Launch Trailer - Nintendo Switch", ["Fire Emblem: Shadow Dragon and the Blade of Light"]);
  ok("90s Game Trailers: Sid Meier's Civilization II (1996)", ["Civilization II"], { releaseYear: 1996 });
  ok("Biohazard/Resident Evil - Official Trailer - PlayStation - 1996", ["Resident Evil"], { releaseYear: 1996 });
  ok("MYST I - Debut Trailer", ["Myst"]);
  ok("Tekken 3 Playstation PS1 Video Game Ad (1998)", ["Tekken 3"], { releaseYear: 1997 });
  ok("Pokémon Emerald JPN TV Commercial (Long) [GBA, 2004] (HD)", ["Pokémon Emerald"], { releaseYear: 2004 });
  no("Mafia II Made Man Trailer", ["Mafia II"], reviewed);
  no("Kingdom Hearts IV 20th Anniversary Announcement Trailer", ["Kingdom Hearts IV"], reviewed);
  no("Need For Speed Pro Street - First Look", ["Need for Speed: ProStreet"], reviewed);
  no("Two Worlds II trailer", ["Two Worlds"]);
});
