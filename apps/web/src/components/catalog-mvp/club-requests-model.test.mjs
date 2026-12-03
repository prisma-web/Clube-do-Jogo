import assert from "node:assert/strict";
import test from "node:test";
import { matchRequest, mergeCommand, normalizeTitle, parseClubRequests } from "./club-requests-model.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("normalizeTitle ignores case, accents and punctuation", () => {
  assert.equal(normalizeTitle("  Pokémon: Edição Ouro!! "), "pokemon edicao ouro");
});

test("parseClubRequests keeps valid rows, ordered by demand", () => {
  const file = parseClubRequests({
    exported_at: "2026-11-30T12:00:00Z",
    requests: [
      { title_key: "a", title: "Menor", demand: 105, clubs: 1, custom_game_ids: [A] },
      { title_key: "b", title: "Maior", demand: 230, clubs: 2, people: 5, platforms: ["PC", 3], release_year: 2001, custom_game_ids: [A, B] },
      { title: "", custom_game_ids: [A] },
      { title: "Sem ids", custom_game_ids: ["not-an-id"] },
      null,
    ],
  });
  assert.equal(file.exportedAt, "2026-11-30T12:00:00Z");
  assert.deepEqual(file.requests.map((r) => r.title), ["Maior", "Menor"]);
  assert.deepEqual(file.requests[0].platforms, ["PC"]);
  assert.equal(file.requests[0].releaseYear, 2001);
  assert.deepEqual(parseClubRequests("garbage"), { exportedAt: null, requests: [] });
});

test("matchRequest prefers published exact matches with the same year", () => {
  const catalog = [
    { id: "c1", title: "Cave Story Remastered", releaseYear: 2011 },
    { id: "c2", title: "Cave Story", aliases: ["Doukutsu Monogatari"], releaseYear: 2004 },
    { id: "c3", title: "Ys", releaseYear: 1987 },
  ];
  const index = [{ id: "i1", title: "Cave Story 3D", releaseYear: 2011 }];
  const matches = matchRequest({ title: "cave story", releaseYear: 2004 }, catalog, index);
  assert.deepEqual(matches.map((m) => [m.id, m.kind, m.source]), [["c2", "exact", "catalog"], ["c1", "partial", "catalog"], ["i1", "partial", "index"]]);
  assert.deepEqual(matchRequest({ title: "Doukutsu Monogatari", releaseYear: null }, catalog).map((m) => m.id), ["c2"]);
  assert.deepEqual(matchRequest({ title: "Ys", releaseYear: null }, catalog).map((m) => m.id), ["c3"], "short titles match exactly only");
  assert.deepEqual(matchRequest({ title: "Jogo inexistente", releaseYear: null }, catalog, index), []);
});

test("mergeCommand names both games", () => {
  assert.equal(mergeCommand(A, B), `npm run custom-games:merge -- --custom ${A} --official ${B}`);
});
