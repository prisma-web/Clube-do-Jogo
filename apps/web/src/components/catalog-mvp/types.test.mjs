import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSearch, safeSource, youtubeId } from "./types.ts";

test("catalog search tolerates accents and casing", () => {
  assert.equal(normalizeSearch("Pokémon Édition"), "pokemon edition");
});

test("trailer embeds only recognized YouTube hosts and valid identifiers", () => {
  assert.equal(
    youtubeId("https://www.youtube.com/watch?v=Abc_def-123"),
    "Abc_def-123",
  );
  assert.equal(youtubeId("https://youtu.be/Abc_def-123"), "Abc_def-123");
  assert.equal(
    youtubeId("https://youtube.com.evil.test/watch?v=Abc_def-123"),
    null,
  );
  assert.equal(youtubeId("https://www.youtube.com/watch?v=invalid"), null);
  assert.equal(youtubeId(null), null);
});

test("provenance links cannot execute untrusted URL schemes", () => {
  assert.equal(safeSource("javascript:alert(1)"), null);
  assert.equal(safeSource("Steam"), null);
  assert.equal(
    safeSource("https://www.wikidata.org/wiki/Q1"),
    "https://www.wikidata.org/wiki/Q1",
  );
});
