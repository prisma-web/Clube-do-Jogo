// Publishes what the discovery passes staged under <data>/enrich/. Runs under worker.lock,
// writes catalog.json once and is idempotent: a staged cover only replaces the cover it was
// found for, a staged trailer only fills an empty slot, and rejected URLs stay rejected.
import { copyFile, readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { backup, loadState, saveState } from "./enrich.mjs";
import { STAGED_COVERS } from "./enrich-covers.mjs";
import { STAGED_TRAILERS } from "./enrich-trailers.mjs";
import { STAGED_EDITIONS, applyEditions } from "./editions.mjs";
import { atomic, coverOrientation, coverage, isBundle, readJson, readiness, withWorkerLock } from "./enrich-lib.mjs";

const exists = (file) => stat(file).then((info) => info.isFile(), () => false);

export async function applyStaged(dir, { execute = false, ids } = {}) {
  const run = async () => {
    const state = await loadState(dir);
    const before = coverage(state.games);
    const covers = (await readJson(resolve(dir, STAGED_COVERS), { games: {} })).games;
    const trailers = (await readJson(resolve(dir, STAGED_TRAILERS), { games: {} })).games;
    const editions = (await readJson(resolve(dir, STAGED_EDITIONS), { games: {} })).games;
    const at = new Date().toISOString();
    const report = { command: "apply", execute, covers: 0, trailers: 0, bundles: 0, rejections: 0, becameReady: 0, skipped: {} };
    const skip = (reason) => { report.skipped[reason] = (report.skipped[reason] || 0) + 1; };
    const touched = [];
    for (const game of state.games) {
      if (ids?.length && !ids.includes(game.id)) continue;
      game.provenance ||= {};
      let changed = false, noted = false;
      const wasReady = game.readiness === "ready";

      if (editions[game.id] && await applyEditions(dir, game, editions[game.id], { execute, at })) { report.bundles++; changed = true; }

      // Visual-check rejections become permanent: the collector skips these URLs too.
      for (const rejection of covers[game.id]?.rejected || []) {
        const known = (game.provenance.rejectedCovers ||= []);
        if (!known.some((old) => old.url === rejection.url)) { known.push(rejection); report.rejections++; noted = true; }
      }
      const cover = covers[game.id]?.candidate;
      if (cover) {
        const staged = resolve(dir, cover.file), target = resolve(dir, "covers", `${game.id}.webp`);
        if (isBundle(game)) skip("cover:bundle-keeps-its-editions");
        else if (game.image_url && coverOrientation(game) === "vertical") skip("cover:already-vertical");
        else if ((game.provenance.cover?.url ?? null) !== (covers[game.id].currentUrl ?? null)) skip("cover:changed-since-discovery");
        else if ((game.provenance.rejectedCovers || []).some((old) => old.url === cover.url)) skip("cover:rejected-url");
        else if (!(await exists(staged))) skip("cover:staged-file-missing");
        else {
          if (execute) {
            if (game.image_url && await exists(target)) {
              const file = `${game.id}.before-${Date.now()}.webp`;
              await copyFile(target, resolve(dir, "covers", file));
              (game.provenance.coverHistory ||= []).push({ ...game.provenance.cover, file, revision: game.revision, replacedAt: at });
            }
            await atomic(target, await readFile(staged));
          }
          const { file, discoveredAt, ...provenance } = cover;
          game.image_url = `/api/local-catalog/${game.id}/cover`;
          game.provenance.cover = { ...provenance, method: "Descoberta automática em lote (enrich covers)", refinedAt: at };
          delete game.provenance.coverFile; // measured the replaced file
          report.covers++; changed = true;
        }
      }

      const trailer = trailers[game.id]?.candidate;
      if (trailer) {
        if (game.trailer_url) skip("trailer:already-present");
        else if ((game.provenance.rejectedTrailers || []).some((old) => old.url === trailer.url)) skip("trailer:rejected-url");
        else {
          const { discoveredAt, ...provenance } = trailer;
          game.trailer_url = trailer.url;
          game.provenance.trailer = { ...provenance, refinedAt: at };
          report.trailers++; changed = true;
        }
      }

      if (noted && !changed) touched.push(game.id); // provenance only: no new revision
      if (!changed) continue;
      game.revision = (Number(game.revision) || 1) + 1;
      game.readiness = readiness(game);
      if (!wasReady && game.readiness === "ready") {
        report.becameReady++;
        const job = state.jobs?.find((entry) => entry.id === game.id);
        if (job && job.status !== "collecting") job.status = "ready";
      }
      touched.push(game.id);
    }
    report.before = before;
    report.after = coverage(state.games);
    if (execute && touched.length) {
      report.backup = await backup(dir);
      await saveState(dir, state);
      const logPath = resolve(dir, "enrich", "applied.json");
      const log = await readJson(logPath, { schema: 1, runs: [] });
      log.runs.push({ at, covers: report.covers, trailers: report.trailers, bundles: report.bundles, games: touched });
      await atomic(logPath, log);
    }
    return report;
  };
  return execute ? withWorkerLock(dir, run) : run();
}
