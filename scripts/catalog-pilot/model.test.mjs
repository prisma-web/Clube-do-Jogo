import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDate,
  releaseRows,
  meta,
  videoIds,
  videoScore,
  clean,
} from "./model.mjs";
test("source text decodes punctuation without inventing prose", () => {
  assert.equal(
    clean("<p>Game &mdash; &ldquo;story&rdquo; &#x1F3AE;</p>"),
    "Game — “story” 🎮",
  );
  assert.equal(clean("&#x110000; &#xD800;"), "");
});
test("preserves date precision; never invents day 1 for year/month releases", () => {
  assert.equal(formatDate("+2025-00-00T00:00:00Z", 9), "2025");
  assert.equal(formatDate("+2025-09-00T00:00:00Z", 10), "09/2025");
  assert.equal(formatDate("+2025-09-04T00:00:00Z", 11), "04/09/2025");
});
test("release context distinguishes early access; never infers platform or territory", () => {
  const s = (date, qualifiers = {}, rank = "normal") => ({
    rank,
    mainsnak: { datavalue: { value: { time: date, precision: 11 } } },
    qualifiers,
  });
  const q = (id) => [{ datavalue: { value: { id } } }];
  const e = {
    claims: {
      P577: [
        s("+2020-01-01T00:00:00Z"),
        s("+2018-01-01T00:00:00Z", {
          P3831: q("early"),
          P400: q("pc"),
          P291: q("br"),
        }),
        s("+2017-01-01T00:00:00Z", {}, "deprecated"),
      ],
    },
  };
  const rows = releaseRows(
    e,
    (id) => ({ early: "early access", pc: "Windows", br: "Brasil" })[id],
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].event, "Acesso antecipado");
  assert.equal(rows[0].platform, "Windows");
  assert.equal(rows[0].region, "Brasil");
  assert.equal(rows[1].region, "Não indicada");
  assert.match(rows[1].event, /tipo não informado/);
});
test("metadata tolerates quote characters and multiline content", () => {
  assert.equal(
    meta(
      `<meta content="A developer's game" property="og:description">`,
      "og:description",
    ),
    "A developer's game",
  );
  assert.equal(
    meta(
      `<meta property='og:image' content='\nhttps://example.org/art.jpg'>`,
      "og:image",
    ),
    "https://example.org/art.jpg",
  );
});
test("video discovery deduplicates embedded IDs; semantic filter rejects sequel and DLC", () => {
  assert.deepEqual(
    videoIds(
      'https://youtu.be/abcdefghijk https://www.youtube.com/embed/abcdefghijk data-video-id="12345678901"',
    ),
    ["abcdefghijk", "12345678901"],
  );
  const seed = { match: "Hollow Knight", reject: ["silksong"] };
  assert.equal(
    videoScore("Hollow Knight Silksong Launch Trailer", seed).score,
    0,
  );
  assert.equal(videoScore("Hollow Knight DLC Trailer", seed).score, 0);
  assert.equal(videoScore("Hollow Knight review", seed).score, 0);
  assert.equal(videoScore("Hollow Knight Launch Trailer", seed).score, 100);
  assert.equal(
    videoScore("Pokémon Legends: Arceus – Official Trailer", {
      match: "Pokemon Legends Arceus",
    }).score,
    80,
  );
});
