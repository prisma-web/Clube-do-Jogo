import test from "node:test";
import assert from "node:assert/strict";
import {
  sourceUrl,
  privateAddress,
  retryDelay,
  nextCheck,
  fullReleaseYear,
  readiness,
  compatibleTitle,
  officialPageMatches,
  wikipediaArticleMatches,
  wikipediaImageUsable,
  officialSynopsisMatches,
  metadataPatch,
} from "./policy.mjs";
test("official synopsis rejects the confirmed franchise-portal description", () => {
  assert.equal(
    officialSynopsisMatches(
      "Tomb Raider",
      "Tomb Raider",
      "Explore the world of Tomb Raider - featuring Lara Croft&#x27;s latest adventures, games, news and more.",
    ),
    false,
  );
  assert.equal(
    officialSynopsisMatches(
      "Tomb Raider",
      "Tomb Raider | Official site",
      "Discover the universe of Tomb Raider: the latest news, games and updates.",
    ),
    false,
  );
  assert.equal(
    officialSynopsisMatches(
      "Tomb Raider",
      "Tomb Raider",
      "Explore o universo de Tomb Raider: jogos, notícias e muito mais.",
    ),
    false,
  );
  assert.equal(
    officialSynopsisMatches(
      "Tomb Raider",
      "Tomb Raider",
      "The official website for Tomb Raider, with games, news and updates.",
    ),
    false,
  );
});
test("legitimate product stories keep words used by portal descriptions", () => {
  for (const text of [
    "Explore the world of Tomb Raider as Lara Croft searches for the lost Scion across ancient tombs.",
    "Lara Croft investigates news of a lost civilization in this action-adventure game.",
    "The latest adventure in the Tomb Raider series sends Lara Croft to a remote island.",
    "Jogue como Lara Croft e explore o mundo em busca de artefatos antigos.",
    "Play a collection of classic games and uncover the story of their creators.",
  ])
    assert.equal(
      officialSynopsisMatches("Tomb Raider", "Tomb Raider | Publisher", text),
      true,
      text,
    );
  assert.equal(
    officialSynopsisMatches(
      "Portal",
      "Portal",
      "Explore the world of Portal and solve puzzles with a portal gun.",
    ),
    true,
  );
  assert.equal(
    officialSynopsisMatches(
      "TLoU",
      "The Last of Us | PlayStation",
      "Joel and Ellie cross a devastated country.",
      ["The Last of Us"],
    ),
    true,
  );
});
test("synopsis still requires a matching product page and actual text", () => {
  assert.equal(
    officialSynopsisMatches(
      "Hades",
      "Hades II",
      "Battle beyond the Underworld.",
    ),
    false,
  );
  assert.equal(
    officialSynopsisMatches(
      "Control",
      "Remedy Entertainment",
      "A supernatural action adventure.",
    ),
    false,
  );
  assert.equal(officialSynopsisMatches("Hades", "Hades", "   "), false);
  assert.equal(
    officialSynopsisMatches(
      "Hades",
      "",
      "A god-like roguelike dungeon crawler.",
    ),
    false,
  );
  assert.equal(officialSynopsisMatches("Hades", "Hades", null), false);
});
test("metadata refresh changes platforms but never edits media or synopsis", () => {
  const before = {
    title: "Game",
    description: "Accepted text",
    image_url: "/cover",
    trailer_url: "https://youtube.com/watch?v=abcdefghijk",
    platforms: ["Old platform"],
    release_year: 2020,
    provenance: {
      cover: { url: "https://example.org/a" },
      synopsis: { method: "reviewed" },
    },
  };
  const original = structuredClone(before);
  const entity = {
    claims: {
      P400: [
        { rank: "normal", mainsnak: { datavalue: { value: { id: "Q1" } } } },
      ],
    },
  };
  const updated = {
    ...before,
    ...metadataPatch(
      before,
      entity,
      () => "New platform",
      "2026-09-22T00:00:00Z",
    ),
  };
  assert.deepEqual(updated.platforms, ["New platform"]);
  assert.deepEqual(before, original);
  for (const key of ["description", "image_url", "trailer_url", "release_year"])
    assert.equal(updated[key], before[key]);
  assert.deepEqual(updated.provenance.cover, before.provenance.cover);
  assert.deepEqual(updated.provenance.synopsis, before.provenance.synopsis);
  assert.equal(updated.provenance.metadataCheckedAt, "2026-09-22T00:00:00Z");
  assert.equal(
    "platforms" in metadataPatch(before, { claims: {} }, () => ""),
    false,
  );
});
test("public source URLs reject private literals, credentials and banned providers", () => {
  for (const url of [
    "http://example.com",
    "https://localhost/x",
    "https://127.0.0.1",
    "https://[::1]",
    "https://user:pass@example.org",
    "https://images.igdb.com/a",
    "https://rawg.io/a",
  ])
    assert.throws(() => sourceUrl(url));
  assert.equal(
    sourceUrl("https://store.steampowered.com/app/1").hostname,
    "store.steampowered.com",
  );
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.18.1.1",
    "192.168.1.1",
    "169.254.169.254",
    "::ffff:127.0.0.1",
    "fe80::1",
    "fd00::1",
  ])
    assert.equal(privateAddress(ip), true);
  assert.equal(privateAddress("8.8.8.8"), false);
});
test("official OG needs product identity, not a sequel or publisher landing page", () => {
  assert.equal(
    officialPageMatches("Control", "Control Resonant | Remedy"),
    false,
  );
  assert.equal(officialPageMatches("Final Fantasy X", "SQUARE ENIX"), false);
  assert.equal(
    officialPageMatches(
      "Mario Kart 8 Deluxe",
      "Mario Kart 8 Deluxe | Nintendo Switch | Nintendo",
    ),
    true,
  );
  assert.equal(
    officialPageMatches(
      "The Last of Us",
      "The Last of Us Part I | PlayStation",
    ),
    false,
  );
});
test("controlled official suffixes retain exact game identity", () => {
  for (const suffix of ["Official Website", "Official Site", "Official"])
    assert.equal(
      officialPageMatches("Stella Sora", `Stella Sora ${suffix} | Yostar`),
      true,
    );
  assert.equal(officialPageMatches("Sokoban", "Sokoban Official"), true);
  assert.equal(
    officialPageMatches("Alias", "Stella Sora Official Website", [
      "Stella Sora",
    ]),
    true,
  );
  for (const title of [
    "Stella Sora 2 Official Website",
    "Stella Sora Remastered Official Website",
    "Stella Sora Definitive Edition Official Website",
    "Yostar Official Website",
    "Stella Sora Official Website News",
    "The Official Website of Stella Sora",
  ])
    assert.equal(officialPageMatches("Stella Sora", title), false, title);
  assert.equal(officialPageMatches("", "Official Website"), false);
  assert.equal(
    officialSynopsisMatches(
      "Stella Sora",
      "Stella Sora Official Website",
      "Journey through a fantasy world.",
    ),
    true,
  );
});
test("Wikipedia redirects need matching entity evidence, not a shared franchise", () => {
  const redirects = [
    { from: "Game title", to: "Series title", tofragment: "Game" },
  ];
  assert.equal(
    wikipediaArticleMatches(
      "Q123",
      { pageid: 1, pageprops: { wikibase_item: "Q123" } },
      redirects,
    ),
    true,
  );
  assert.equal(
    wikipediaArticleMatches(
      "Q123",
      { pageid: 1, pageprops: { wikibase_item: "Q456" } },
      redirects,
    ),
    false,
  );
  assert.equal(
    wikipediaArticleMatches("Q123", { pageid: 1 }, redirects),
    false,
  );
  assert.equal(
    wikipediaArticleMatches("Q123", {
      pageid: 1,
      pageprops: { wikibase_item: "Q456" },
    }),
    false,
  );
  assert.equal(wikipediaArticleMatches("Q123", { pageid: 1 }), true);
  assert.equal(
    wikipediaArticleMatches("Q123", {
      pageid: 1,
      pageprops: { wikibase_item: "Q123" },
    }),
    true,
  );
  for (const page of [
    undefined,
    null,
    { missing: "" },
    { invalid: "" },
    { pageid: -1 },
  ])
    assert.equal(wikipediaArticleMatches("Q123", page), false);
  assert.equal(wikipediaArticleMatches("", { pageid: 1 }), false);
});
test("Wikipedia horizontal logos have a narrow size exception without upscaling", () => {
  const logo = "https://upload.wikimedia.org/wikipedia/en/a/ab/Game_logo.png";
  assert.equal(wikipediaImageUsable(160, 240, logo), true);
  assert.equal(wikipediaImageUsable(240, 160, "https://example.org/art.jpg"), true);
  assert.equal(wikipediaImageUsable(300, 64, logo), true);
  assert.equal(wikipediaImageUsable(384, 64, logo), true);
  assert.equal(wikipediaImageUsable(385, 64, logo), false);
  assert.equal(wikipediaImageUsable(299, 100, logo), false);
  assert.equal(wikipediaImageUsable(300, 63, logo), false);
  assert.equal(wikipediaImageUsable(100, 300, logo), false);
  assert.equal(wikipediaImageUsable(320, 80, "https://example.org/320px-Game%20WORDMARK.svg.png"), true);
  for (const url of [
    "https://example.org/game.jpg?label=logo",
    "https://example.org/logo/game.jpg",
    "https://example.org/catalog.jpg",
    "https://example.org/%invalid_logo.png",
    "invalid_logo.png",
  ]) assert.equal(wikipediaImageUsable(320, 80, url), false, url);
  for (const [width, height] of [[NaN, 160], [160, Infinity], [0, 160], [160, -1], [undefined, 160]])
    assert.equal(wikipediaImageUsable(width, height, logo), false);
});
test("backoff respects server Retry-After including HTTP date", () => {
  assert.equal(retryDelay("120", 0), 120000);
  assert.equal(retryDelay(null, 2), 20000);
  assert.equal(
    retryDelay(
      "Tue, 22 Sep 2026 12:02:00 GMT",
      0,
      Date.parse("2026-09-22T12:00:00Z"),
    ),
    120000,
  );
});
test("future year-only release, recent and stable games get different schedules", () => {
  const now = Date.parse("2026-09-22T00:00:00Z"),
    day = 86400000;
  assert.equal(
    Date.parse(
      nextCheck({ releases: [{ date: "+2027-00-00T00:00:00Z" }] }, now),
    ),
    now + 3 * day,
  );
  assert.equal(
    Date.parse(nextCheck({ release_year: 2026 }, now)),
    now + 7 * day,
  );
  assert.equal(
    Date.parse(nextCheck({ release_year: 1998 }, now)),
    now + 180 * day,
  );
  assert.equal(Date.parse(nextCheck({}, now)), now + 7 * day);
});
test("imprecise publication ranges schedule refresh without inventing dates", () => {
  const now = Date.parse("2026-09-22T00:00:00Z"),
    day = 86400000;
  const check = (date, precision) =>
    Date.parse(
      nextCheck(
        {
          release_year: null,
          releases: [
            { date, precision, event: "Lançamento — tipo não informado" },
          ],
        },
        now,
      ),
    );
  // Marvel 1943's cached value is year-only, not a January release.
  assert.equal(check("+2026-00-00T00:00:00Z", 9), now + 7 * day);
  assert.equal(check("+2026-01-01T00:00:00Z", 9), now + 7 * day);
  assert.equal(check("+2027-00-00T00:00:00Z", 9), now + 3 * day);
  assert.equal(check("+2025-00-00T00:00:00Z", 9), now + 180 * day);
  assert.equal(check("+2026-09-00T00:00:00Z", 10), now + 7 * day);
  assert.equal(check("+2026-06-00T00:00:00Z", 10), now + 7 * day);
  assert.equal(check("+2026-10-00T00:00:00Z", 10), now + 3 * day);
  assert.equal(check("+2026-05-00T00:00:00Z", 10), now + 180 * day);
  assert.equal(check("+2026-01-01T00:00:00Z", 11), now + 180 * day);
});
test("unqualified dates never silently become full release year", () => {
  assert.equal(
    fullReleaseYear([
      {
        date: "+2018-01-01T00:00:00Z",
        precision: 11,
        event: "Acesso antecipado",
      },
      {
        date: "+2020-09-01T00:00:00Z",
        precision: 11,
        event: "Lançamento completo",
      },
    ]),
    2020,
  );
  assert.equal(
    fullReleaseYear([
      {
        date: "+2018-01-01T00:00:00Z",
        precision: 11,
        event: "Lançamento — tipo não informado",
      },
    ]),
    null,
  );
});
test("minimum completeness does not require trailers or extra metadata", () => {
  assert.equal(
    readiness({ image_url: "/a", description: "A game", platforms: ["PC"] }),
    "ready",
  );
  assert.equal(
    readiness({ description: "A game", platforms: ["PC"] }),
    "review",
  );
  assert.equal(readiness({}), "collected");
});
test("records resting on production data stay legacy until real sources replace them", () => {
  const legacy = { source: "production-export", igdbIds: ["1"] };
  const full = { image_url: "/a", description: "A game", platforms: ["PC"] };
  assert.equal(readiness({ ...full, qid: null, provenance: { legacy } }), "legacy");
  assert.equal(readiness({ ...full, qid: "Q1", provenance: { legacy, cover: { source: "igdb-legacy" } } }), "legacy");
  assert.equal(readiness({ ...full, qid: "Q1", provenance: { legacy, synopsis: { source: "igdb-legacy" } } }), "legacy");
  assert.equal(readiness({ ...full, qid: "Q1", provenance: { legacy, cover: { source: "https://en.wikipedia.org/" } } }), "ready");
});
test("Steam editions do not silently become unrelated games", () => {
  assert.equal(compatibleTitle("Hades", "Hades II"), false);
  assert.equal(compatibleTitle("Portal", "Portal 2"), false);
  assert.equal(
    compatibleTitle("Resident Evil 4 (2023)", "Resident Evil 4"),
    true,
  );
  assert.equal(
    compatibleTitle("Disco Elysium", "Disco Elysium - The Final Cut"),
    true,
  );
  assert.equal(
    compatibleTitle("Dark Souls", "DARK SOULS™: REMASTERED"),
    false,
  );
});
