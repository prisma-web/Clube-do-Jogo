import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  readFile,
  readdir,
  rename,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createFileCatalog,
  createSnapshotReader,
  createFileCatalogRequests,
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
  assert.equal((await client.search("", { sort: "recent" }))[0].id, id(2));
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
  assert.deepEqual((await client.search("Game 1"))[0], after);
});
