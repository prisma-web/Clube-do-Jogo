import { readFile } from "node:fs/promises";

export function validateCohort(value, games) {
  if (value?.schema !== 1 || !Array.isArray(value.games) || !value.games.length || value.games.length > 10000)
    throw Error("invalid_cohort");
  const known = new Map(games.map(game => [game.id, game.qid]));
  const ids = new Set();
  for (const game of value.games) {
    if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(game.id) || !/^Q\d+$/.test(game.qid) ||
        ids.has(game.id) || known.get(game.id) !== game.qid) throw Error("unknown_duplicate_or_changed_cohort_identity");
    ids.add(game.id);
  }
  return ids;
}

export async function readCohort(path, games) {
  return path ? validateCohort(JSON.parse(await readFile(path, "utf8")), games) : null;
}
export const inCohort = (games, ids) => ids ? games.filter(game => ids.has(game.id)) : games;
