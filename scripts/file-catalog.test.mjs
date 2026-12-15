import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  readFile,
  readdir,
  rename,
  mkdir,
  symlink,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createFileCatalog,
  createSnapshotReader,
  createFileCatalogRequests,
  fileCatalogScreenshots,
  readFileCatalogScreenshot,
} from "../apps/web/src/lib/file-catalog.ts";

test("concurrent cold readers share one parsed snapshot and failed loads recover", async () => {
  const { directory } = await fixture([game(1)]);
  const read = createSnapshotReader(directory);
  const results = await Promise.all(Array.from({ length: 24 }, () => read()));
  assert.equal(new Set(results).size, 1);
  await writeFile(join(directory, "catalog.json"), "invalid JSON");
  await assert.rejects(read);
  await writeFile(
    join(directory, "catalog.json"),
    JSON.stringify({ schema: 1, stats: {}, games: [game(2)] }),
  );
  assert.equal((await read()).games[0].id, id(2));
});

test("pending discovery/status uses the local allowlist and distinguishes collected/review/ready", async () => {
  const { directory } = await fixture([
    game(1),
    game(2, { readiness: "review" }),
  ]);
  await writeFile(
    join(directory, "priority-index.json"),
    JSON.stringify({
      schema: 1,
      games: [
        { id: id(1), title: "Game One" },
        { id: id(2), title: "Game Two" },
        { id: id(3), title: "Game Three", aliases: ["Ação"] },
      ],
    }),
  );
  const requests = createFileCatalogRequests(directory);
  assert.deepEqual(
    (await requests({ query: "game" })).map((game) => game.id),
    [id(2), id(3)],
  );
  assert.equal((await requests({ id: id(1) }))[0].state, "published");
  assert.equal((await requests({ id: id(2) }))[0].state, "manual_review");
  assert.equal((await requests({ query: "acao" }))[0].id, id(3));
  assert.deepEqual(await requests({ id: id(99) }), []);
});

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const game = (n, extra = {}) => ({
  id: id(n),
  title: `Game ${n}`,
  aliases: [],
  description: "Verified synopsis",
  platforms: ["Windows"],
  image_url: "/owned-cover.webp",
  readiness: "ready",
  revision: 1,
  genres: [],
  ...extra,
});
async function fixture(games) {
  const directory = await mkdtemp(join(tmpdir(), "clube-file-catalog-test-"));
  await writeFile(
    join(directory, "catalog.json"),
    JSON.stringify({ schema: 1, games, stats: {} }),
  );
  return { directory, client: createFileCatalog(directory) };
}

test("curated identities can extend the 10k seed while retaining a bounded allowlist", async (t) => {
  const { directory, client } = await fixture([game(1)]);
  t.after(() => rm(directory, { recursive: true, force: true }));
  const rows = Array.from({ length: 20_000 }, (_, i) => ({ id: id(i + 1), title: `Game ${i + 1}` }));
  const path = join(directory, "priority-index.json");
  await writeFile(path, JSON.stringify({ schema: 1, games: rows }));
  const requests = createFileCatalogRequests(directory);
  assert.equal((await requests({ id: id(20_000) }))[0].state, "queued");
  assert.equal(await client.request(id(20_000)), "queued");
  assert.equal(await client.request(id(20_001)), "not_allowed");
  assert.equal((await client.search("")).length, 1, "admission does not publish blank cards");
  rows.push({ id: id(20_001), title: "Beyond the bound" });
  await writeFile(path, JSON.stringify({ schema: 1, games: rows }));
  await assert.rejects(requests({ id: id(20_001) }), /Invalid priority index/);
});

test("only minimum-ready entries project, with no private evidence or invented scores", async () => {
  const { client } = await fixture([
    game(1, { provenance: { secret: "private" } }),
    game(2, { readiness: "review" }),
    game(3, { platforms: [] }),
    game(4, { image_url: null }),
    game(5, { description: "" }),
  ]);
  const rows = await client.search("");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].average_rating, null);
  assert.equal(rows[0].duration_hours, null);
  assert.equal(rows[0].revision, 1);
  assert.equal("provenance" in rows[0], false);
  assert.match(rows[0].image_url, /\/cover\?v=1$/);
  assert.equal(await client.get(id(2)), null);
});

test("gallery projection accepts five unique owned assets, never source URLs or another game's files", async () => {
  const hash = (n) => String(n).padStart(64, "0");
  const url = (n, gameId = id(1)) =>
    `/api/local-catalog/${gameId}/screenshots/${hash(n)}`;
  const expected = Array.from({ length: 5 }, (_, i) => url(i + 1));
  const row = game(1, {
    screenshot_urls: [
      "https://source.example/private.jpg",
      "file:///private/screenshot.webp",
      url(1, id(2)),
      `/api/local-catalog/${id(1)}/screenshots/../../catalog.json`,
      url(1),
      url(1),
      ...expected.slice(1),
      url(6),
      `${url(7)}?debug=1`,
    ],
  });
  assert.deepEqual(fileCatalogScreenshots(row), expected);
  const { client } = await fixture([row]);
  assert.deepEqual((await client.get(id(1))).screenshot_urls, expected);
});

test("local gallery files must be listed, bounded, and contained in their own directory", async () => {
  const hash = "a".repeat(64);
  const second = "b".repeat(64);
  const urls = [hash, second].map(
    (value) => `/api/local-catalog/${id(1)}/screenshots/${value}`,
  );
  const row = game(1, { screenshot_urls: urls });
  const { directory } = await fixture([row]);
  const images = join(directory, "screenshots", id(1));
  await mkdir(images, { recursive: true });
  await writeFile(join(images, `${hash}.webp`), "image-fixture");
  assert.equal(
    (await readFileCatalogScreenshot(directory, row, hash)).toString(),
    "image-fixture",
  );
  assert.equal(
    await readFileCatalogScreenshot(directory, row, "c".repeat(64)),
    null,
  );
  assert.equal(
    await readFileCatalogScreenshot(directory, row, "../../catalog.json"),
    null,
  );
  assert.equal(await readFileCatalogScreenshot(directory, row, second), null);
  await symlink(
    join(directory, "catalog.json"),
    join(images, `${second}.webp`),
  );
  assert.equal(await readFileCatalogScreenshot(directory, row, second), null);
  await writeFile(join(images, `${hash}.webp`), Buffer.alloc(2_000_001));
  assert.equal(await readFileCatalogScreenshot(directory, row, hash), null);
});

test("accent-folded aliases, real priority, pagination and source filters", async () => {
  const { directory } = await fixture([
    game(1, {
      title: "Ação",
      aliases: ["Adventure"],
      priority: 1,
      release_year: 2020,
    }),
    game(2, { priority: 20, genres: ["RPG"], release_year: 2027 }),
    game(3, { priority: 5, release_year: 2025 }),
  ]);
  const client = createFileCatalog(directory, {
    platformAliases: () => ["Windows"],
    genreAliases: () => ["RPG"],
    now: () => new Date("2026-09-22"),
  });
  assert.equal((await client.search("acao"))[0].id, id(1));
  assert.equal((await client.search("adventure"))[0].id, id(1));
  assert.deepEqual(
    (await client.search("", { offset: 1, limit: 1 })).map((g) => g.id),
    [id(3)],
  );
  assert.equal((await client.search("", { sort: "recent" }))[0].id, id(3));
  assert.deepEqual(
    (await client.search("", { sort: "anticipated" })).map((g) => g.id),
    [id(2)],
  );
  assert.equal(
    (await client.search("", { platform: "PC", genre: "role-playing" })).length,
    1,
  );
  assert.equal((await client.search("", { year: 2020 })).length, 1);
});

test("demand accepts only indexed UUIDs and writes an atomic idempotent outbox", async () => {
  const { directory, client } = await fixture([game(1)]);
  await writeFile(
    join(directory, "priority-index.json"),
    JSON.stringify({ schema: 1, games: [{ id: id(2) }] }),
  );
  assert.equal(await client.request(id(1)), "published");
  assert.equal(await client.request(id(3)), "not_allowed");
  assert.equal(await client.request("../../anything"), "not_allowed");
  assert.deepEqual(
    await Promise.all([client.request(id(2)), client.request(id(2))]),
    ["queued", "queued"],
  );
  assert.deepEqual(await readdir(join(directory, "requests")), [
    `${id(2)}.json`,
  ]);
  assert.equal(
    JSON.parse(await readFile(join(directory, "requests", `${id(2)}.json`)))
      .gameId,
    id(2),
  );
  assert.equal(
    JSON.parse(await readFile(join(directory, "catalog.json"))).games.length,
    1,
  );
});

test("atomic replacement invalidates snapshots; duplicate identities are rejected", async () => {
  const { directory } = await fixture([game(1)]);
  const read = createSnapshotReader(directory);
  assert.equal((await read()).games.length, 1);
  const temporary = join(directory, "next.json");
  await writeFile(
    temporary,
    JSON.stringify({ schema: 1, stats: {}, games: [game(1), game(2)] }),
  );
  await rename(temporary, join(directory, "catalog.json"));
  assert.equal((await read()).games.length, 2);
  await writeFile(
    temporary,
    JSON.stringify({ schema: 1, stats: {}, games: [game(1), game(1)] }),
  );
  await rename(temporary, join(directory, "catalog.json"));
  await assert.rejects(read, /Invalid local catalog/);
});

test("media refinement becomes visible through the same client without changing game identity", async () => {
  const original = game(1, { trailer_url: null });
  const screenshots = [
    `/api/local-catalog/${original.id}/screenshots/${"d".repeat(64)}`,
  ];
  const { directory, client } = await fixture([original]);
  const before = await client.get(original.id);
  assert.equal(before.trailer_url, null);
  const temporary = join(directory, "refined.json");
  await writeFile(
    temporary,
    JSON.stringify({
      schema: 1,
      stats: {},
      games: [
        {
          ...original,
          revision: 2,
          image_url: "/refined-portrait.webp",
          trailer_url: "https://www.youtube.com/watch?v=eyxGvVBlSDQ",
          screenshot_urls: screenshots,
          provenance: { cover: { source: "https://official.example/game" } },
        },
      ],
    }),
  );
  await rename(temporary, join(directory, "catalog.json"));
  const after = await client.get(original.id);
  assert.equal(after.id, before.id);
  assert.equal(after.title, before.title);
  assert.equal(after.description, before.description);
  assert.deepEqual(after.platforms, before.platforms);
  assert.equal(after.revision, 2);
  assert.match(after.image_url, /\/cover\?v=2$/);
  assert.notEqual(after.image_url, before.image_url);
  assert.equal(
    after.trailer_url,
    "https://www.youtube.com/watch?v=eyxGvVBlSDQ",
  );
  assert.equal("provenance" in after, false);
  assert.deepEqual(after.screenshot_urls, screenshots);
  assert.deepEqual((await client.search("Game 1"))[0], after);
});

test('search ranks by relevance first: "Port" finds Portal and Portal 2 before more popular partial matches', async (t) => {
  const titles = [
    ["Metal Gear Solid: Portable Ops", 19837],
    ["Nintendo Switch Sports", 18945],
    ["Transport Tycoon Deluxe", 18740],
    ["Portal", 9992],
    ["Portal 2", 9991],
    ["Wii Sports", 9848],
  ];
  const { directory, client } = await fixture(
    titles.map(([title, priority], index) => game(index + 1, { title, priority })),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  const found = (await client.search("Port")).map((g) => g.title);
  assert.deepEqual(found.slice(0, 3), ["Portal", "Portal 2", "Metal Gear Solid: Portable Ops"]);
  assert.deepEqual((await client.search("portal")).map((g) => g.title).slice(0, 2), ["Portal", "Portal 2"]);
  assert.deepEqual((await client.search("portla")).map((g) => g.title).slice(0, 2), ["Portal", "Portal 2"]);
  assert.equal((await client.search(""))[0].title, "Metal Gear Solid: Portable Ops");
});

test("legacy records resolve by id but stay out of search", async (t) => {
  const { directory, client } = await fixture([
    game(1),
    game(2, { title: "Rolla", readiness: "legacy", qid: null, image_url: null, platforms: [], description: "" }),
    game(3, { title: "Rolla Review", readiness: "review" }),
  ]);
  t.after(() => rm(directory, { recursive: true, force: true }));
  assert.deepEqual((await client.search("rolla")).map((g) => g.id), []);
  assert.deepEqual((await client.search("")).map((g) => g.id), [id(1)]);
  const legacy = await client.get(id(2));
  assert.equal(legacy?.title, "Rolla");
  assert.equal(legacy?.image_url, null);
  assert.equal(await client.get(id(3)), null, "a pending review is still not published");
  assert.equal(await client.request(id(2)), "published");
});

test("Lançamentos runs from the newest release back, Futuros from the soonest on", async () => {
  const dated = (n, date, extra) => {
    const precision = { 4: 9, 7: 10, 10: 11 }[date.length];
    return game(n, {
      release_year: Number(date.slice(0, 4)),
      releases: [{ date: `+${(date + "-00-00").slice(0, 10)}T00:00:00Z`, precision, event: "Lançamento" }],
      ...extra,
    });
  };
  const { directory } = await fixture([
    dated(1, "2026-02-27", { priority: 9000 }),
    dated(2, "2026-12-10", { priority: 8000 }),
    dated(3, "2026-11-19"),
    dated(4, "2027"),
    dated(5, "2027-01-15"),
    dated(6, "2025-09-25", { priority: 9999 }),
  ]);
  const client = createFileCatalog(directory, { now: () => new Date("2026-12-03T22:00:00Z") });
  const listed = async (sort) => (await client.search("", { sort })).map((row) => row.release_date);
  assert.deepEqual(await listed("recent"), ["2026-11-19", "2026-02-27", "2025-09-25"]);
  assert.deepEqual(await listed("anticipated"), ["2026-12-10", "2027-01-15", "2027"]);
});

test("Futuros puts year-only games by popularity and announced undated games last; Anúncios runs newest first", async () => {
  const year = (n, value, extra) => game(n, {
    release_year: value,
    releases: [{ date: `+${value}-00-00T00:00:00Z`, precision: 9, event: "Lançamento" }],
    ...extra,
  });
  const { directory } = await fixture([
    year(1, 2027, { popularity: 3, priority: 9999 }),
    year(2, 2027, { popularity: 40 }),
    game(3, { release_year: null, releasePending: true, popularity: 90, announcement: { at: "2026-12-10", source: "wikidata-p6949" } }),
    game(4, { release_year: null, popularity: 90 }),
    year(5, 2027, { popularity: 40, priority: 50, announcement: { at: "2026-11-02", source: "wikidata-created" } }),
    year(6, 2027, { announcement: { at: "2026-08-01", source: "wikidata-p6949" } }),
    year(7, 2027, { announcement: { at: "2026-12", source: "wikidata-p6949" } }),
    year(8, 2027, { announcement: { at: "2026", source: "wikidata-p6949" } }),
    year(9, 2027, { announcement: { at: "2026-12-20", source: "wikidata-p6949" } }),
  ]);
  const client = createFileCatalog(directory, { now: () => new Date("2026-12-15T12:00:00Z") });
  const titles = async (options) => (await client.search("", options)).map((row) => row.title);
  assert.deepEqual(await titles({ sort: "anticipated" }),
    ["Game 5", "Game 2", "Game 1", "Game 6", "Game 7", "Game 8", "Game 9", "Game 3"]);
  assert.deepEqual(await titles({ sort: "announced" }), ["Game 3", "Game 7", "Game 5", "Game 6"]);
  assert.deepEqual(await titles({ sort: "announced", announcedWithinDays: 90 }), ["Game 3", "Game 7", "Game 5"]);
  const [revealed] = await client.search("", { sort: "announced" });
  assert.deepEqual([revealed.announced_at, revealed.announced_source, revealed.awaiting_release], ["2026-12-10", "wikidata-p6949", true]);
  const [dated] = await client.search("", { sort: "anticipated" });
  assert.equal("awaiting_release" in dated, false, "a dated game carries no awaiting flag");
});
