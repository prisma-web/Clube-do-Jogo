import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  coverOrientation, editionCoverUrls, localCoverUrl, packGeometry, parseLocalCover, shouldContain,
} from "../../packages/domain/src/catalog-cover.ts";
import { fileCatalogCoverUrl, fileCatalogEditions, readFileCatalogEdition } from "../../apps/web/src/lib/file-catalog.ts";
import { editionUrl, validEditionList, pairedParts, editionIdentity } from "./editions.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const hash = (digit) => String(digit).repeat(64);

test("orientation and contain thresholds", () => {
  assert.equal(coverOrientation(600, 900), "vertical");
  assert.equal(coverOrientation(1280, 640), "horizontal");
  assert.equal(coverOrientation(500, 500), "square");
  assert.equal(coverOrientation(undefined, 900), "unknown");
  assert.equal(shouldContain(600, 900), false);
  assert.equal(shouldContain(600, 800), false, "3:4 box art keeps the plain crop");
  assert.equal(shouldContain(500, 500), true);
  assert.equal(shouldContain(1280, 640), true);
});

test("cover URL hints survive a round trip and other sources carry none", () => {
  assert.deepEqual(parseLocalCover(localCoverUrl(id, { version: 7, editions: 3 })), { id, version: "7", editions: 3, contain: false });
  assert.deepEqual(parseLocalCover(localCoverUrl(id, { version: 2, contain: true })), { id, version: "2", editions: 0, contain: true });
  assert.deepEqual(parseLocalCover(`/api/local-catalog/${id}/cover`), { id, version: null, editions: 0, contain: false });
  assert.equal(parseLocalCover(`/api/local-catalog/${id}/cover?editions=9`).editions, 0, "more than five is not a pack");
  assert.equal(parseLocalCover("https://images.example/cover.jpg"), null);
  assert.equal(parseLocalCover(undefined), null);
  assert.deepEqual(editionCoverUrls({ id, version: "7", editions: 2, contain: false }),
    [`/api/local-catalog/${id}/cover?edition=0&v=7`, `/api/local-catalog/${id}/cover?edition=1&v=7`]);
});

test("pack geometry tiles the frame for two to five editions", () => {
  for (let count = 2; count <= 5; count++) {
    const { slices, separators } = packGeometry(count);
    assert.equal(slices.length, count);
    assert.equal(separators.length, count - 1);
    assert.match(slices[0].polygon, /^polygon\(0% 0, /);
    assert.match(slices.at(-1).polygon, /, 100% 0, 100% 100%, /);
    for (let i = 1; i < count; i++) {
      const [, , rightTop, rightBottom] = /polygon\(([\d.]+)% 0, ([\d.]+)% 0, ([\d.]+)% 100%, ([\d.]+)% 100%\)/.exec(slices[i - 1].polygon).slice(1).map(Number).reduce((a, v, k) => (a[k] = v, a), []);
      const next = /polygon\(([\d.]+)% 0, ([\d.]+)% 0, ([\d.]+)% 100%, ([\d.]+)% 100%\)/.exec(slices[i].polygon).slice(1).map(Number);
      assert.equal(next[0], separators[i - 1].top);
      assert.equal(next[3], separators[i - 1].bottom);
      assert.ok(rightTop >= 0 && rightBottom >= 0);
    }
    assert.ok(slices.every((slice) => slice.center > 0 && slice.center < 100 && slice.minWidth <= 100));
    assert.ok(slices.every((slice, i) => !i || slice.center > slices[i - 1].center));
  }
  assert.equal(packGeometry(9).slices.length, 5);
});

test("file catalog: editions are local, hashed and at least two; cover URL carries hints", async () => {
  const editions = [{ title: "Ruby", cover: editionUrl(id, hash(1)) }, { title: "Sapphire", cover: editionUrl(id, hash(2)) }];
  const record = { id, revision: 4, editions, provenance: { cover: { width: 446, height: 223 } } };
  assert.deepEqual(fileCatalogEditions(record).map((edition) => edition.hash), [hash(1), hash(2)]);
  assert.deepEqual(validEditionList(editions, id), editions);
  assert.equal(fileCatalogEditions({ id, editions: editions.slice(0, 1) }).length, 0);
  assert.equal(fileCatalogEditions({ id, editions: [editions[0], { title: "X", cover: "https://evil.example/a.webp" }] }).length, 0);
  assert.equal(fileCatalogEditions({ id, editions: [editions[0], { title: "X", cover: `/api/local-catalog/${id}/cover?edition=../../x` }] }).length, 0);
  assert.deepEqual(parseLocalCover(fileCatalogCoverUrl(record, 4)), { id, version: "4", editions: 2, contain: false });
  assert.equal(parseLocalCover(fileCatalogCoverUrl({ id, provenance: { cover: { width: 446, height: 223 } } }, 1)).contain, true);
  assert.equal(parseLocalCover(fileCatalogCoverUrl({ id, provenance: { cover: { width: 1200, height: 600, storedWidth: 600, storedHeight: 900 } } }, 1)).contain, false);
  assert.equal(parseLocalCover(fileCatalogCoverUrl({ id, provenance: { cover: {} } }, 1)).contain, false);
  assert.equal(fileCatalogCoverUrl({ id, provenance: { cover: { width: 446, height: 223 } } }, 1), `/api/local-catalog/${id}/cover?v=1&fit=contain&ar=2`);
  assert.equal(fileCatalogCoverUrl({ id, provenance: { cover: { width: 1200, height: 600, storedWidth: 600, storedHeight: 900 } } }, 1), `/api/local-catalog/${id}/cover?v=1&ar=0.667`);
  assert.equal(fileCatalogCoverUrl({ id, provenance: { cover: {} } }, 1), `/api/local-catalog/${id}/cover?v=1`);
  assert.doesNotMatch(fileCatalogCoverUrl(record, 4), /ar=/, "an edition pack has no single shape");

  const directory = await mkdtemp(join(tmpdir(), "catalog-editions-"));
  try {
    await mkdir(join(directory, "editions", id), { recursive: true });
    await writeFile(join(directory, "editions", id, `${hash(1)}.webp`), "ruby");
    assert.equal(String(await readFileCatalogEdition(directory, record, hash(1))), "ruby");
    assert.equal(String(await readFileCatalogEdition(directory, record, "0")), "ruby");
    assert.equal(await readFileCatalogEdition(directory, record, "1"), null, "listed but missing on disk");
    assert.equal(await readFileCatalogEdition(directory, record, hash(3)), null, "not an edition of this game");
    assert.equal(await readFileCatalogEdition(directory, record, "4"), null);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("paired releases come from Wikidata classes; editions match archive naming", () => {
  const claim = (id) => ({ rank: "normal", mainsnak: { datavalue: { value: { id } } } });
  assert.deepEqual(pairedParts({ claims: { P31: [claim("Q116774927")], P527: [claim("Q1"), claim("Q2")] } }), ["Q1", "Q2"]);
  assert.deepEqual(pairedParts({ claims: { P31: [claim("Q16070115")], P527: [claim("Q1"), claim("Q2")] } }), [], "a compilation is not a pair");
  assert.deepEqual(editionIdentity({ platforms: ["Nintendo DS"], release_year: 2012 }, "Pokémon Black 2").aliases,
    ["Pokémon Black 2 Version", "Pokémon Black 2 Edition", "Pokémon Black Version 2"]);
});
