import test from "node:test";
import assert from "node:assert/strict";
import { discover } from "./trailers-probe.mjs";
test("extracts links and embedded data without treating arbitrary IDs as videos", () => {
  const result = discover(
    '<title>Game</title><a href="https://youtu.be/abcdefghijk">Trailer</a><div data-youtube-id="12345678901"></div><script src="/game.js"></script><script src="https://other.org/a.js"></script><script src="/_Incapsula_Resource?challenge=1"></script><script src="/telemetry.js"></script>"id":"notyoutube1"',
    "https://game.org/",
  );
  assert.deepEqual(
    result.candidates.map((c) => c.id),
    ["abcdefghijk", "12345678901"],
  );
  assert.deepEqual(result.scripts, ["https://game.org/game.js"]);
  assert.equal(result.title, "Game");
});
test("recognizes JSON escaped YouTube URLs and deduplicates", () => {
  assert.equal(
    discover(
      "https:\\/\\/www.youtube.com\\/embed\\/abcdefghijk https://youtu.be/abcdefghijk",
      "https://game.org/",
    ).candidates.length,
    1,
  );
});
test("recognizes the data-video attribute used by the original Arceus page", () => {
  assert.deepEqual(
    discover(
      '<button data-video="eyxGvVBlSDQ">Watch</button>',
      "https://legends.arceus.pokemon.com/en-us/",
    ).candidates.map((c) => c.id),
    ["eyxGvVBlSDQ"],
  );
});
