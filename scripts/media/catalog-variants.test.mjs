import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { ORIGINAL_KEY, makeVariant, planBackfill, putVariants, runBackfill, variantKey, variantWidths } from "./catalog-variants-lib.mjs";

const hash = (char) => char.repeat(64);
const cover = (char) => `catalog/covers/${hash(char)}.webp`;
const avatar = (char, type = "webp") => `avatars/0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11/${hash(char)}.${type}`;
const shot = (char) => `catalog/screenshots/${hash(char)}.webp`;

function fakeStorage(objects = {}) {
  const store = new Map(Object.entries(objects));
  const puts = [];
  return {
    store,
    puts,
    async put(key, body, { contentType }) {
      puts.push({ key, contentType });
      store.set(key, body);
    },
    async get(key) {
      return store.get(key) ?? null;
    },
    async list(prefix) {
      return [...store.keys()].filter((key) => key.startsWith(prefix)).sort();
    },
  };
}

const image = (width, height) =>
  sharp({ create: { width, height, channels: 3, background: "#336699" } }).webp().toBuffer();

test("variant keys sit next to the original and only catalog originals have variants", () => {
  assert.equal(variantKey(cover("a"), 200), `catalog/covers/${hash("a")}.w200.webp`);
  assert.deepEqual(variantWidths(cover("a")), [200, 400]);
  assert.deepEqual(variantWidths(shot("a")), [640, 960]);
  assert.deepEqual(variantWidths(avatar("a")), [160, 320]);
  assert.equal(variantKey(avatar("a", "jpg"), 160), avatar("a").replace(".webp", ".w160.webp"));
  assert.deepEqual(variantWidths(variantKey(avatar("a"), 160)), []);
  assert.deepEqual(variantWidths(`catalog/covers/${hash("a")}.w200.webp`), []);
  assert.deepEqual(variantWidths("avatars/x/y.webp"), []);
  assert.equal(ORIGINAL_KEY.test(`catalog/covers/${hash("A")}.webp`), false);
});

test("variants are width-bounded, keep the aspect and never upscale", async () => {
  const big = await makeVariant(cover("a"), await image(600, 900), 200);
  const meta = await sharp(big).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 200);
  assert.equal(meta.height, 300);
  const small = await sharp(await makeVariant(cover("a"), await image(150, 200), 400)).metadata();
  assert.equal(small.width, 150);
  assert.equal(small.height, 200);
});

test("an avatar variant is bounded by its shorter side, because it is cropped to a square", async () => {
  const wide = await sharp(await makeVariant(avatar("a"), await image(512, 256), 160)).metadata();
  assert.deepEqual([wide.width, wide.height], [320, 160]);
  const tall = await sharp(await makeVariant(avatar("a"), await image(256, 512), 160)).metadata();
  assert.deepEqual([tall.width, tall.height], [160, 320]);
  const small = await sharp(await makeVariant(avatar("a"), await image(100, 120), 160)).metadata();
  assert.deepEqual([small.width, small.height], [100, 120]);
});

test("putVariants writes every width with the webp content type", async () => {
  const storage = fakeStorage();
  assert.equal(await putVariants(storage, cover("a"), await image(600, 900)), 2);
  assert.deepEqual(storage.puts.map((put) => put.key), [variantKey(cover("a"), 200), variantKey(cover("a"), 400)]);
  assert.ok(storage.puts.every((put) => put.contentType === "image/webp"));
});

test("dry run plans the missing variants and writes nothing", async () => {
  const storage = fakeStorage({
    [cover("a")]: await image(600, 900),
    [cover("b")]: await image(600, 900),
    [variantKey(cover("b"), 200)]: Buffer.from("x"),
    [variantKey(cover("b"), 400)]: Buffer.from("x"),
    [shot("c")]: await image(1280, 960),
    [avatar("d", "jpg")]: await image(512, 512),
    "catalog/covers/not-a-hash.webp": Buffer.from("x"),
  });
  const before = storage.store.size;
  const report = await runBackfill(storage, { sample: 2 });
  assert.equal(report.mode, "dry-run");
  assert.equal(report.originals, 4);
  assert.equal(report.alreadyComplete, 1);
  assert.equal(report.pendingObjects, 3);
  assert.equal(report.variantsPlanned, 6);
  assert.equal(report.sample.length, 2);
  assert.equal(report.created, 0);
  assert.equal(storage.puts.length, 0);
  assert.equal(storage.store.size, before);
});

test("execute creates only the missing variants, is idempotent and honors the limit", async () => {
  const storage = fakeStorage({
    [cover("a")]: await image(600, 900),
    [cover("b")]: await image(600, 900),
    [shot("c")]: await image(1280, 960),
    [variantKey(cover("b"), 200)]: Buffer.from("keep"),
  });
  const limited = await runBackfill(storage, { execute: true, limit: 1, concurrency: 2 });
  assert.equal(limited.selected, 1);
  assert.equal(limited.failed, 0);
  assert.equal(storage.puts.length, 2);
  const full = await runBackfill(storage, { execute: true, concurrency: 2 });
  assert.equal(full.failed, 0);
  assert.equal(storage.store.get(variantKey(cover("b"), 200)).toString(), "keep");
  assert.ok(storage.store.has(variantKey(cover("b"), 400)));
  assert.ok(storage.store.has(variantKey(shot("c"), 640)));
  assert.equal((await sharp(storage.store.get(variantKey(shot("c"), 640))).metadata()).width, 640);
  assert.equal((await sharp(storage.store.get(variantKey(shot("c"), 960))).metadata()).width, 960);
  const again = await planBackfill(storage);
  assert.equal(again.pendingTotal, 0);
  const putsBefore = storage.puts.length;
  assert.equal((await runBackfill(storage, { execute: true })).created, 0);
  assert.equal(storage.puts.length, putsBefore);
});

test("a corrupt original is reported without stopping the others", async () => {
  const storage = fakeStorage({ [cover("a")]: Buffer.from("not an image"), [cover("b")]: await image(600, 900) });
  const report = await runBackfill(storage, { execute: true });
  assert.equal(report.failed, 1);
  assert.equal(report.created, 2);
  assert.match(report.failures[0], /catalog\/covers\/a+\.webp/);
});
