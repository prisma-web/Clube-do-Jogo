import test from "node:test";
import assert from "node:assert/strict";
import {
  platformCatalog,
  platformId,
  gamePlatformIds,
  normalizePlatformName,
  LOCAL_PLATFORM_ID_BASE,
} from "../packages/domain/src/catalog-taxonomy.ts";

test("all existing platform IDs remain stable", () => {
  const existing = {
    PC: 6,
    "PlayStation 4": 48,
    "PlayStation 5": 167,
    "Xbox One": 49,
    "Xbox Series X|S": 169,
    "Nintendo Switch": 130,
    Linux: 3,
    macOS: 14,
    iOS: 39,
    Android: 34,
    "PlayStation 3": 9,
    "Xbox 360": 12,
    Wii: 5,
    "Wii U": 41,
    "PlayStation 2": 8,
    PlayStation: 7,
    "Super Nintendo": 19,
    "Nintendo 64": 4,
    GameCube: 21,
    "Nintendo DS": 20,
    "Nintendo 3DS": 37,
  };
  for (const [name, expected] of Object.entries(existing))
    assert.equal(platformId(name), expected, name);
});

test("observed Portuguese/English labels resolve without inventing provider IDs", () => {
  for (const name of [
    "Xbox Series X e Series S",
    "Xbox Series X/S",
    "Xbox Series X and Series S",
    "Xbox Series X e S",
  ])
    assert.equal(platformId(name), 169);
  assert.equal(platformId("Super Famicom"), 19);
  assert.equal(platformId("SNES"), 19);
  for (const aliases of [
    ["Nintendo Entertainment System", "NES", "Nintendinho"],
    ["Game Boy", "GB"],
    ["Game Boy Color", "GBC"],
    ["Game Boy Advance", "GBA"],
    ["Sega Genesis", "Mega Drive"],
    ["Dreamcast", "Sega Dreamcast"],
    ["PlayStation Portable", "PSP"],
    ["PlayStation Vita", "PS Vita"],
    ["Nintendo Switch 2", "NS2"],
  ]) {
    const ids = aliases.map(platformId);
    assert.ok(ids[0] >= LOCAL_PLATFORM_ID_BASE);
    assert.equal(new Set(ids).size, 1);
    assert.equal(
      platformCatalog.find((platform) => platform.id === ids[0]).idNamespace,
      "catalog",
    );
  }
});

test("normalization is conservative and generation/platform identities stay separate", () => {
  assert.equal(platformId("  PLAYSTATION   4 "), 48);
  assert.equal(platformId("PlayStation® 4"), 48);
  assert.equal(platformId("PlayStation™ 4"), 48);
  assert.equal(platformId("ＰＳ４"), 48);
  assert.equal(normalizePlatformName("  nINTÉNDó   64  "), "nintendo 64");
  for (const names of [
    ["Nintendo Switch", "Nintendo Switch 2"],
    ["Game Boy", "Game Boy Color", "Game Boy Advance"],
    ["Xbox", "Xbox One", "Xbox 360", "Xbox Series X|S"],
    ["Nintendo 3DS", "New Nintendo 3DS"],
  ])
    assert.equal(new Set(names.map(platformId)).size, names.length);
  assert.equal(platformId("Famicom Disk System"), undefined);
  assert.equal(platformId("Unknown system"), undefined);
});

test("IDs/aliases are unambiguous, and existing stored IDs are not dropped", () => {
  assert.equal(
    new Set(platformCatalog.map((platform) => platform.id)).size,
    platformCatalog.length,
  );
  const aliases = new Map();
  for (const platform of platformCatalog)
    for (const name of [
      platform.name,
      platform.abbreviation,
      ...platform.aliases,
    ]) {
      const key = normalizePlatformName(name);
      if (aliases.has(key)) assert.equal(aliases.get(key), platform.id, name);
      aliases.set(key, platform.id);
    }
  assert.deepEqual(
    gamePlatformIds({
      platforms: ["SNES", "Super Nintendo", "Xbox Series X e Series S"],
      platform_ids: [19, 42],
    }),
    [19, 42, 169],
  );
});
