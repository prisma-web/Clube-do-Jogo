import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  betterCover,
  steamCover,
  pageIdentity,
  trailerScore,
  rankedVideos,
  improveMedia,
  needsRefinement,
} from "./media.mjs";
import { videoIds } from "../catalog-pilot/model.mjs";

test("prefers portrait once, never downgrades accepted vertical art", () => {
  assert.ok(
    betterCover({ width: 1000, height: 500 }, { width: 268, height: 372 }),
  );
  assert.equal(
    betterCover({ width: 600, height: 900 }, { width: 900, height: 1200 }),
    false,
  );
  assert.equal(
    betterCover({ width: 600, height: 900 }, { width: 900, height: 600 }),
    false,
  );
});
test("Steam asset must belong to the current identity and use the manifest path", () => {
  const item = {
    appid: 10,
    success: 1,
    name: "Game",
    assets: {
      asset_url_format: "steam/apps/10/${FILENAME}?t=123",
      library_capsule_2x: "hash/library_capsule_2x.jpg",
    },
  };
  assert.match(
    steamCover(item, { title: "Game" }, 10).url,
    /\/hash\/library_capsule_2x.jpg\?t=123$/,
  );
  assert.equal(steamCover(item, { title: "Game 2" }, 10), null);
  assert.equal(steamCover(item, { title: "Game" }, 11), null);
  assert.equal(
    steamCover(
      { ...item, assets: { ...item.assets, library_capsule_2x: "../old.jpg" } },
      { title: "Game" },
      10,
    ),
    null,
  );
});
test("Nintendo slogan cannot obscure the identity-bearing title; Arceus data-video works", () => {
  assert.ok(
    pageIdentity(
      '<meta property="og:title" content="Journey into the past"><title>Pok&eacute;mon Legends: Arceus | Nintendo</title>',
      { title: "Pokémon Legends: Arceus" },
    ),
  );
  assert.equal(
    pageIdentity("<title>Pokémon Legends: Z-A</title>", {
      title: "Pokémon Legends: Arceus",
    }),
    undefined,
  );
  assert.deepEqual(
    videoIds('<button data-video="eyxGvVBlSDQ">Watch</button>'),
    ["eyxGvVBlSDQ"],
  );
});
test("trailers rank by context and reject sequels and making-of", () => {
  assert.equal(
    trailerScore(
      {
        title:
          "HEARTSTEEL Live My Life | Trailer das skins – League of Legends",
      },
      { title: "League of Legends" },
      { official: true },
    ),
    0,
  );
  const game = { title: "God of War (2018)" };
  assert.equal(
    trailerScore({ title: "God of War II launch trailer" }, game, {}),
    0,
  );
  assert.equal(
    trailerScore({ title: "God of War Ragnarök launch trailer" }, game, {}),
    0,
  );
  assert.ok(
    trailerScore({ title: "God of War 2018 launch trailer" }, game, {}) > 0,
  );
  assert.equal(
    trailerScore({ title: "God of War making of trailer" }, game, {}),
    0,
  );
  assert.ok(trailerScore({ title: "God of War launch trailer" }, game, {}) > 0);
  assert.equal(
    rankedVideos([
      { id: "a", official: true, contextScore: -100 },
      { id: "b", contextScore: 100 },
    ])[0].id,
    "b",
  );
  const arceus = { title: "Pokémon Legends: Arceus" };
  const video = {
    title: "Hisuian. Final. Starter. Evolutions. | Pokémon Legends: Arceus",
    author_name: "The Official Pokémon YouTube channel",
  };
  assert.ok(trailerScore(video, arceus, { official: true }) > 0);
  assert.equal(trailerScore(video, arceus, {}), 0);
});
test("media refinement publishes portrait without touching metadata and is idempotent", async () => {
  const game = {
    qid: "Q10",
    title: "Game",
    description: "Keep",
    platforms: ["PC"],
    image_url: "/cover",
    trailer_url: "https://youtu.be/abcdefghijk",
    provenance: { cover: { width: 900, height: 400 } },
  };
  const entity = {
    claims: { P1733: [{ mainsnak: { datavalue: { value: "10" } } }] },
  };
  const png = await sharp({
    create: { width: 200, height: 300, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  let calls = 0,
    publishes = 0;
  const io = {
    get: async (url) => {
      calls++;
      return {
        url,
        bytes: url.includes("GetItems")
          ? Buffer.from(
              JSON.stringify({
                response: {
                  store_items: [
                    {
                      appid: 10,
                      success: 1,
                      name: "Game",
                      assets: {
                        asset_url_format: "steam/apps/10/${FILENAME}",
                        library_capsule_2x: "hash/cover.jpg",
                      },
                    },
                  ],
                },
              }),
            )
          : png,
      };
    },
    publishCover: async (c) => {
      publishes++;
      game.provenance.cover = c;
    },
  };
  const result = await improveMedia(game, entity, io);
  assert.equal(result.coverChanged, true);
  assert.equal(publishes, 1);
  assert.equal(game.description, "Keep");
  assert.deepEqual(game.platforms, ["PC"]);
  await improveMedia(game, entity, io);
  assert.equal(calls, 2);
  assert.equal(needsRefinement(game), false);
});
test("failed sources preserve accepted media and bounded retries cool down", async () => {
  const game = {
    qid: "Q10",
    title: "Game",
    image_url: "/old",
    trailer_url: null,
    provenance: { cover: { width: 900, height: 400 } },
  };
  const result = await improveMedia(
    game,
    {
      claims: {
        P856: [{ mainsnak: { datavalue: { value: "https://example.org/" } } }],
      },
    },
    {
      get: async () => {
        throw Error("HTTP 503");
      },
      publishCover: async () => {
        throw Error("must not publish");
      },
    },
  );
  assert.equal(game.image_url, "/old");
  game.provenance.mediaRefinement = result;
  assert.equal(needsRefinement(game), false);
  assert.equal(needsRefinement(game, Date.parse(result.at) + 86400001), true);
  game.provenance.mediaRefinement = { ...result, issues: ["Stopped"] };
  assert.equal(
    needsRefinement(game),
    true,
    "resource pause can resume without source retry delay",
  );
});
