// Small, resumable local catalog. No product database, auth keys, or model CLI.
// seed | collect | refresh | status; --import-pilot /absolute/dir; --limit N; --id UUID
import {
  readFile,
  writeFile,
  mkdir,
  rename,
  open,
  unlink,
  copyFile,
  stat,
  statfs,
  readdir,
} from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { lookup } from "node:dns/promises";
import { setDefaultResultOrder } from "node:dns";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { encodeCover, improveMedia, needsRefinement, pageIdentity } from "./media.mjs";
import { YOUTUBE_HOST, blockedHere, parseProxyOembed, proxyOembedUrl } from "./youtube.mjs";
import { values, clean, meta, qualifierIds } from "../catalog-pilot/model.mjs";
import {
  sourceUrl,
  privateAddress,
  retryDelay,
  nextCheck,
  readiness,
  compatibleTitle,
  metadataPatch,
  officialPageMatches,
  officialSynopsisMatches,
  wikipediaArticleMatches,
  wikipediaImageUsable,
} from "./policy.mjs";
import {
  migrateGame,
  setCollectedSynopsis,
  rejectCollectedSynopsis,
  sourceSynopsisText,
} from "./synopses.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// Some hosts have an unusable IPv6 answer for YouTube: prefer IPv4. Where YouTube is
// blocked outright (0.0.0.0 and ::), oEmbed goes through noembed.com, see youtube.mjs.
setDefaultResultOrder("ipv4first");
const dir = resolve(
  process.env.CATALOG_LOCAL_DIR || resolve(root, ".local/catalog-mvp"),
);
const command = process.argv[2] || "status";
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};
const limit = Number(arg("--limit") || 100);
const maximumLimit = command === "expand" ? 10_000 : 1_000;
if (
  ![
    "seed",
    "expand",
    "reconcile",
    "collect",
    "refresh",
    "refine",
    "apply-review",
    "schedule",
    "status",
  ].includes(command) ||
  !Number.isInteger(limit) ||
  limit < 1 ||
  limit > maximumLimit
)
  throw new Error("Invalid command/limit");
await mkdir(resolve(dir, "covers"), { recursive: true });
await mkdir(resolve(dir, "cache"), { recursive: true });
const path = resolve(dir, "catalog.json");
async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
}
async function atomic(file, data) {
  const tmp = file + ".tmp";
  await writeFile(
    tmp,
    typeof data === "string" || Buffer.isBuffer(data)
      ? data
      : JSON.stringify(data),
  );
  await rename(tmp, file);
}
let state = await readJson(path, null);
if (command === "status") {
  console.log(
    JSON.stringify(state?.stats || { error: "Run seed first" }, null, 2),
  );
  process.exit(state ? 0 : 1);
}
const lock = resolve(dir, "worker.lock");
try {
  const h = await open(lock, "wx");
  await h.writeFile(String(process.pid));
  await h.close();
} catch (e) {
  if (e.code === "EEXIST")
    throw new Error(
      "Worker lock exists. Inspect the PID in worker.lock; remove only if that worker is no longer running.",
    );
  throw e;
}
let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});
sharp.concurrency(1);
sharp.cache(false);
async function save() {
  // Bilingual synopses: any game that gained a legacy description is migrated (idempotent).
  for (const g of state.games) migrateGame(g);
  state.stats = {
    total: state.games.length,
    ready: state.games.filter((g) => g.readiness === "ready").length,
    review: state.games.filter((g) => g.readiness === "review").length,
    collected: state.games.filter((g) => g.readiness === "collected").length,
    requests: state.requests,
    bytes: state.bytes,
    updatedAt: new Date().toISOString(),
    externalLlmCalls: 0,
  };
  await atomic(path, state);
}
const validId = (id) =>
  /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(id);
function addIndexed(row) {
  if (!/^Q\d+$/.test(row.qid) || !validId(row.id) || !row.title)
    throw new Error("Invalid index identity");
  let game = state.games.find((g) => g.id === row.id || g.qid === row.qid);
  if (!game) {
    game = {
      id: row.id,
      qid: row.qid,
      title: row.title,
      priority: row.priority,
      aliases: row.aliases || [],
      description: "",
      platforms: [],
      genres: [],
      release_year: null,
      duration_hours: null,
      average_rating: null,
      image_url: null,
      screenshot_urls: [],
      trailer_url: null,
      revision: 1,
      releases: [],
      issues: [],
      readiness: "collected",
      provenance: {
        wikidata: `https://www.wikidata.org/wiki/${row.qid}`,
        prioritySignals: row.signals,
        releaseYear: "Ainda não determinado",
      },
    };
    state.games.push(game);
    state.jobs.push({
      id: row.id,
      priority: row.priority,
      status: "queued",
      attempts: 0,
      nextAttemptAt: null,
    });
  }
  game.priority = row.priority;
  state.jobs.find((j) => j.id === game.id).priority = row.priority;
  return game;
}
try {
  // Re-read under the lock; cleanup still runs if another writer left invalid data.
  state = await readJson(path, null);
  if (command === "seed") {
    if (state)
      throw new Error("Catalog already exists; seed never overwrites it");
    const rows = gunzipSync(
      await readFile(resolve(root, "data/catalog/pilot-20260908.jsonl.gz")),
    )
      .toString()
      .trim()
      .split("\n")
      .map(JSON.parse)
      .slice(1)
      .map((x) => ({ table: x.table, ...JSON.parse(x.rowJson) }));
    state = {
      schema: 1,
      requests: 0,
      bytes: 0,
      cooldowns: {},
      games: [],
      jobs: [],
      seedSource:
        "data/catalog/pilot-20260908.jsonl.gz (published identity and baseline text; no new LLM calls)",
    };
    for (const index of rows
      .filter((r) => r.table === "catalog_index")
      .sort((a, b) => b.priority - a.priority)) {
      const published = rows.find(
        (r) => r.table === "published_games" && r.id === index.id,
      )?.payload;
      const evidence = rows
        .filter(
          (r) =>
            r.table === "catalog_candidates" &&
            r.payload?.game?.id === index.id,
        )
        .flatMap((r) => r.payload.evidence || []);
      const qids = [
        ...new Set(
          evidence
            .map((e) => e.url?.match(/wikidata.org\/wiki\/(Q\d+)/)?.[1])
            .filter(Boolean),
        ),
      ];
      if (qids.length !== 1 || !published)
        throw new Error(`Ambiguous seed ${index.title}`);
      const g = {
        ...published,
        average_rating: null,
        duration_hours: null,
        image_url: null,
        screenshot_urls: [],
        trailer_url: null,
        qid: qids[0],
        releases: [],
        provenance: {
          wikidata: `https://www.wikidata.org/wiki/${qids[0]}`,
          synopsis: {
            source: evidence.find((e) => e.field === "description")?.url,
            method:
              "Texto do catálogo inicial revisado; importado do snapshot de 08/09, sem nova chamada de LLM.",
          },
          baseline: state.seedSource,
        },
        issues: [],
        readiness: "collected",
      };
      state.games.push(g);
      state.jobs.push({
        id: g.id,
        priority: index.priority,
        status: "queued",
        attempts: 0,
        nextAttemptAt: null,
      });
    }
    await save();
  }
  if (!state) throw new Error("Run seed first");
  if (command === "schedule") {
    for (const job of state.jobs) {
      const game = state.games.find((g) => g.id === job.id);
      const checked = Date.parse(game?.provenance.metadataCheckedAt || "");
      if (Number.isFinite(checked))
        job.nextMetadataAt = nextCheck(game, checked);
    }
    await save();
  }
  if (command === "reconcile") {
    const index = await readJson(resolve(dir, "priority-index.json"), null);
    for (const redirect of index?.identityReview?.redirects || []) {
      if (
        !/^Q\d+$/.test(redirect.from) ||
        !/^Q\d+$/.test(redirect.to) ||
        !validId(redirect.retainedId) ||
        !validId(redirect.duplicateId)
      )
        throw new Error("Invalid reviewed redirect");
      const proof = await readJson(
        resolve(dir, "cache/entities", `${redirect.from}.json`),
        null,
      );
      if (proof?.id !== redirect.to)
        throw new Error("Redirect lacks cached identity evidence");
      const game = state.games.find((g) => g.id === redirect.retainedId);
      if (!game || ![redirect.from, redirect.to].includes(game.qid))
        throw new Error("Redirect does not match retained identity");
      const duplicate = state.games.find((g) => g.id === redirect.duplicateId);
      if (duplicate && duplicate.qid !== redirect.to)
        throw new Error("Duplicate identity mismatch");
      if (duplicate) {
        (state.mergedGames ||= []).push({
          game: duplicate,
          job: state.jobs.find((j) => j.id === duplicate.id),
          into: game.id,
          reason: "Wikidata redirect verified; original UUID retained",
          at: new Date().toISOString(),
        });
        state.games = state.games.filter((g) => g.id !== duplicate.id);
        state.jobs = state.jobs.filter((j) => j.id !== duplicate.id);
      }
      game.qid = redirect.to;
      game.provenance.wikidata = `https://www.wikidata.org/wiki/${redirect.to}`;
      game.provenance.identityRedirect = redirect;
      await atomic(
        resolve(dir, "cache/entities", `${redirect.to}.json`),
        proof,
      );
    }
    await save();
  }
  if (command === "expand") {
    const index = await readJson(resolve(dir, "priority-index.json"), null);
    if (index?.schema !== 1 || !Array.isArray(index.games))
      throw new Error("Build priority-index.json first");
    for (const row of index.games.slice(0, limit)) addIndexed(row);
    await save();
  }
  if (command === "collect") {
    const requestsDir = resolve(dir, "requests");
    await mkdir(requestsDir, { recursive: true });
    const requests = (await readdir(requestsDir))
      .filter((n) => validId(n.replace(/\.json$/, "")) && n.endsWith(".json"))
      .slice(0, 20);
    if (requests.length) {
      const index = await readJson(resolve(dir, "priority-index.json"), {
        games: [],
      });
      await mkdir(resolve(requestsDir, "processed"), { recursive: true });
      for (const name of requests) {
        const request = await readJson(resolve(requestsDir, name), null);
        const row = index.games.find(
          (g) => g.id === request?.gameId && `${g.id}.json` === name,
        );
        if (row) {
          const game = addIndexed(row),
            job = state.jobs.find((j) => j.id === game.id);
          if (game.readiness !== "ready") {
            job.priority = 20000 + Number(row.priority || 0);
            // Requests cannot bypass a failed source's cooldown/backoff.
            if (job.status !== "retry") job.status = "queued";
          }
          await save();
        }
        await rename(
          resolve(requestsDir, name),
          resolve(requestsDir, "processed", `${Date.now()}-${name}`),
        );
      }
    }
  }
  if (arg("--id") && !state.jobs.some((j) => j.id === arg("--id")))
    throw new Error("ID is not in the catalog allowlist");
  if (arg("--reject-trailer")) {
    if (!["collect", "refine"].includes(command) || !arg("--id"))
      throw new Error(
        "--reject-trailer requires collect/refine --id UUID and a reason",
      );
    const g = state.games.find((g) => g.id === arg("--id"));
    if (g.trailer_url) {
      (g.provenance.rejectedTrailers ||= []).push({
        ...g.provenance.trailer,
        url: g.trailer_url,
        reason: arg("--reject-trailer"),
        rejectedAt: new Date().toISOString(),
      });
      g.trailer_url = null;
      g.revision = (Number(g.revision) || 1) + 1;
      delete g.provenance.trailer;
      await save();
    }
  }
  if (arg("--reject-cover")) {
    if (command !== "collect" || !arg("--id"))
      throw new Error("--reject-cover requires collect --id UUID and a reason");
    const g = state.games.find((g) => g.id === arg("--id"));
    if (g.image_url) {
      const file = `${g.id}.rejected-${Date.now()}.webp`;
      await copyFile(
        resolve(dir, "covers", g.id + ".webp"),
        resolve(dir, "covers", file),
      );
      (g.provenance.rejectedCovers ||= []).push({
        ...g.provenance.cover,
        reason: arg("--reject-cover"),
        file,
        rejectedAt: new Date().toISOString(),
      });
      g.image_url = null;
      g.revision = (Number(g.revision) || 1) + 1;
      delete g.provenance.cover;
      g.readiness = readiness(g);
      await save();
    }
  }
  if (arg("--reject-synopsis")) {
    if (command !== "collect" || !arg("--id"))
      throw new Error(
        "--reject-synopsis requires collect --id UUID and a reason",
      );
    const g = state.games.find((g) => g.id === arg("--id"));
    if (g.description) {
      (g.provenance.rejectedSynopses ||= []).push({
        ...g.provenance.synopsis,
        text: sourceSynopsisText(g),
        reason: arg("--reject-synopsis"),
        rejectedAt: new Date().toISOString(),
      });
      // The entry stays in g.synopses with status "rejected"; description becomes "".
      rejectCollectedSynopsis(g, arg("--reject-synopsis"));
      g.revision = (Number(g.revision) || 1) + 1;
      delete g.provenance.synopsis;
      g.readiness = readiness(g);
      await save();
    }
  }
  if (!["refine", "apply-review"].includes(command))
    for (const job of state.jobs)
      if (job.status === "collecting") job.status = "queued";
  const imported = arg("--import-pilot");
  if (imported) {
    const source = resolve(imported),
      report = await readJson(resolve(source, "results.json"), null);
    if (!report?.games) throw new Error("Invalid pilot");
    const passes = await Promise.all(
      ["supplement.json", "refinements.json", "review.json"].map((f) =>
        readJson(resolve(source, f), {}),
      ),
    );
    for (const original of report.games) {
      const g = state.games.find(
        (x) =>
          x.qid === original.qid ||
          x.provenance.identityRedirect?.from === original.qid,
      );
      if (!g) continue;
      let p = {
        ...original,
        ...passes[0].games?.[g.qid],
        ...passes[1].games?.[g.qid],
      };
      const review = passes[2][g.qid] || {};
      if (review.useCover) {
        if (basename(review.useCover) !== review.useCover)
          throw new Error("Invalid cover record");
        p.cover = (await readJson(resolve(source, review.useCover))).cover;
      }
      if (review.synopsis) p.synopsis = review.synopsis;
      if ("trailer" in review) p.trailer = review.trailer;
      if (p.cover?.file) {
        if (basename(p.cover.file) !== p.cover.file)
          throw new Error("Invalid media path");
        await copyFile(
          resolve(source, p.cover.file),
          resolve(dir, "covers", g.id + ".webp"),
        );
        g.image_url = `/api/local-catalog/${g.id}/cover`;
        g.provenance.cover = {
          ...p.cover,
          review: review.coverVerified ? "visually-reviewed" : "previous-pilot",
          importedFrom: source,
        };
      }
      if (p.synopsis?.text) setCollectedSynopsis(g, p.synopsis.text, p.synopsis);
      if (p.trailer?.url) {
        g.trailer_url = p.trailer.url;
        g.provenance.trailer = {
          ...p.trailer,
          review: review.trailerVerified ? "identity-reviewed" : "candidate",
        };
      }
      if (p.releases?.every((r) => r.display)) g.releases = p.releases;
      g.provenance.importedPilot = source;
      g.revision = (Number(g.revision) || 1) + 1;
      g.readiness = readiness(g);
    }
    await save();
  }
  if (["seed", "expand", "reconcile", "schedule"].includes(command)) {
    console.log(JSON.stringify(state.stats));
  } else {
    const capacity = await statfs(dir);
    if (capacity.bavail * capacity.bsize < 512_000_000)
      throw new Error("Less than 512MB disk headroom");
    const ua =
      process.env.CATALOG_USER_AGENT ||
      "ClubeCatalogMVP/1.0 (https://github.com/prisma-web/Clube-do-Jogo; local catalog research)";
    let deadline = Infinity;
    const last = new Map();
    async function get(raw, cap = 4_000_000, redirects = 0) {
      if (stopping) throw new Error("Stopped");
      const u = sourceUrl(raw),
        host = u.hostname;
      const youtube = YOUTUBE_HOST.test(host);
      const addresses = await lookup(host, { all: true, ...(youtube ? { family: 4 } : {}) });
      if (youtube && blockedHere(addresses)) {
        const proxy = proxyOembedUrl(u.href);
        if (!proxy) throw new Error(`${host}: blocked on this machine`);
        const proxied = await get(proxy, cap, redirects);
        return {
          bytes: Buffer.from(JSON.stringify(parseProxyOembed(proxied.bytes))),
          url: u.href,
        };
      }
      if (!addresses.length || addresses.some((a) => privateAddress(a.address)))
        throw new Error("Non-public address blocked");
      const delay =
        host.endsWith("wikidata.org") || host.endsWith("wikipedia.org")
          ? 1400
          : cap === 8_000_000 ? 250 : 1100;
      const start = Math.max(
        Date.now(),
        (last.get(host) || 0) + delay,
        Date.parse(state.cooldowns[host] || "") || 0,
      );
      if (start + 1000 > deadline)
        throw new Error(`Deadline/cooldown: ${host}`);
      while (Date.now() < start) {
        if (stopping) throw new Error("Stopped");
        await new Promise((r) =>
          setTimeout(r, Math.min(500, start - Date.now())),
        );
      }
      last.set(host, Date.now());
      state.requests++;
      const response = await fetch(u, {
        redirect: "manual",
        signal: AbortSignal.timeout(
          Math.max(1, Math.min(15000, deadline - Date.now())),
        ),
        headers: { "User-Agent": ua },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        if (redirects >= 3) throw new Error("Too many redirects");
        return get(
          new URL(response.headers.get("location"), u).href,
          cap,
          redirects + 1,
        );
      }
      if (!response.ok) {
        await response.body?.cancel();
        if ([429, 503].includes(response.status)) {
          state.cooldowns[host] = new Date(
            Date.now() + retryDelay(response.headers.get("retry-after")),
          ).toISOString();
        }
        throw new Error(`${host}: HTTP ${response.status}`);
      }
      const chunks = [];
      let n = 0;
      for await (const chunk of response.body) {
        n += chunk.length;
        state.bytes += chunk.length;
        if (n > cap) throw new Error(`Response exceeds ${cap} bytes`);
        chunks.push(chunk);
      }
      return { bytes: Buffer.concat(chunks), url: u.href };
    }
    const json = async (url) => JSON.parse((await get(url)).bytes.toString());
    const mediaCache = resolve(dir, "cache/media");
    await mkdir(mediaCache, { recursive: true });
    const mediaGet = async (url, cap = 4_000_000) => {
      // Cache discovery pages/JSON for one day, not original full-resolution images.
      // Failed responses never poison the cache; fetch retains SSRF/cooldown guards.
      const key = createHash("sha256")
        .update(sourceUrl(url).href)
        .digest("hex");
      const file = resolve(mediaCache, key + ".json");
      if (cap <= 4_000_000) {
        let cached;
        try { cached = JSON.parse(gunzipSync(await readFile(file + ".gz")).toString()); }
        catch (error) { if (error.code !== "ENOENT") throw error; cached = await readJson(file, null); }
        if (cached && Date.now() - cached.at < 86400000) {
          const bytes = Buffer.from(cached.body, "base64");
          if (bytes.length <= cap) return { bytes, url: cached.url };
        }
      }
      const result = await get(url, cap);
      if (cap <= 4_000_000)
        await atomic(file + ".gz", gzipSync(JSON.stringify({
          at: Date.now(),
          url: result.url,
          body: result.bytes.toString("base64"),
        })));
      return result;
    };
    const api = (ids, props = "claims|labels|sitelinks") =>
      "https://www.wikidata.org/w/api.php?" +
      new URLSearchParams({
        action: "wbgetentities",
        format: "json",
        ids: ids.join("|"),
        props,
        languages: "pt|en|mul",
        maxlag: "5",
      });
    async function entities(ids, props, cacheFile, refresh = false) {
      // Large full entities live in separate files; a batch never parses the
      // entire growing catalog. The original 100-entity cache remains intact.
      const full = props !== "labels";
      let cached = full ? {} : await readJson(cacheFile, {});
      if (full) {
        const folder = resolve(dir, "cache/entities");
        await mkdir(folder, { recursive: true });
        if (!(await readJson(resolve(folder, "migration.json"), null))) {
          const legacy = await readJson(cacheFile, {});
          for (const [id, entity] of Object.entries(legacy))
            if (/^Q\d+$/.test(id))
              await atomic(resolve(folder, `${id}.json`), entity);
          await atomic(resolve(folder, "migration.json"), { complete: true });
        }
        for (const id of ids) {
          if (!/^Q\d+$/.test(id)) throw new Error("Invalid entity ID");
          const entity = await readJson(resolve(folder, `${id}.json`), null);
          if (entity) cached[id] = entity;
        }
      }
      const missing = ids.filter((id) => refresh || !cached[id]);
      const batch = props === "labels" ? 50 : 5;
      for (let i = 0; i < missing.length; i += batch) {
        if (stopping) break;
        let r;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            r = await json(api(missing.slice(i, i + batch), props));
            if (r.entities) break;
            if (r.error?.code === "maxlag")
              state.cooldowns["www.wikidata.org"] = new Date(
                Date.now() + 60000 * 2 ** attempt,
              ).toISOString();
            throw new Error(r.error?.info || "Wikidata returned no entities");
          } catch (err) {
            await save();
            console.log(
              JSON.stringify({
                retry: "Wikidata",
                attempt: attempt + 1,
                error: err.message,
              }),
            );
            if (attempt === 2) throw err;
          }
        }
        Object.assign(cached, r.entities);
        if (full) {
          for (const [id, entity] of Object.entries(r.entities))
            if (/^Q\d+$/.test(id))
              await atomic(
                resolve(dir, "cache/entities", `${id}.json`),
                entity,
              );
        } else await atomic(cacheFile, cached);
        await save();
      }
      return cached;
    }
    const reviewInput = command === "apply-review"
      ? await readJson(resolve(arg("--input") || "missing-review-input.json"), null)
      : null;
    const reviewModule = command === "apply-review" ? await import("./review-apply.mjs") : null;
    const validatedReviews = reviewModule ? reviewModule.validateReviewBatch(reviewInput, state.games) : [];
    const reviewDecisions = new Map(validatedReviews
      .filter((decision) => !reviewModule.alreadyApplied(state.games.find((g) => g.id === decision.gameId), decision))
      .map((decision) => [decision.gameId, decision]));
    const mediaOnly = command === "refine" || command === "apply-review";
    let jobs = state.jobs
      .filter(
        (j) =>
          (!arg("--id") || j.id === arg("--id")) &&
          (command === "apply-review" ? reviewDecisions.has(j.id) : command === "refine"
            ? needsRefinement(state.games.find((g) => g.id === j.id))
            : command === "refresh"
              ? Date.parse(j.nextMetadataAt || "") <= Date.now()
              : j.status === "queued" ||
                (j.status === "retry" &&
                  Date.parse(j.nextAttemptAt || "") <= Date.now())),
      )
      .sort((a, b) => b.priority - a.priority)
      .slice(0, limit);
    if (arg("--id") && command === "refresh")
      jobs = state.jobs.filter((j) => j.id === arg("--id"));
    if (arg("--id") && command === "collect")
      jobs = state.jobs.filter((j) => j.id === arg("--id"));
    if (arg("--id") && command === "refine")
      jobs = state.jobs.filter((j) => j.id === arg("--id"));
    const selected = jobs.map((j) => state.games.find((g) => g.id === j.id));
    const es = command === "apply-review" ? {} : await entities(
      selected.map((g) => g.qid),
      "claims|labels|sitelinks",
      resolve(dir, "cache/entities.json"),
      command === "refresh",
    );
    const ids = mediaOnly ? [] : [
      ...new Set(
        selected.flatMap((g) => {
          const e = es[g.qid];
          return [
            ...["P400", "P136", "P178"].flatMap((p) =>
              values(e, p).map((v) => v.id),
            ),
            ...qualifierIds(e),
          ].filter(Boolean);
        }),
      ),
    ];
    const labels =
      mediaOnly
        ? {}
        : await entities(
            ids,
            "labels",
            resolve(dir, "cache/labels.json"),
            command === "refresh",
          );
    const label = (id) =>
      labels[id]?.labels?.pt?.value ||
      labels[id]?.labels?.en?.value ||
      labels[id]?.labels?.mul?.value ||
      id;
    for (const job of jobs) {
      if (stopping) break;
      const memory = await readFile("/proc/meminfo", "utf8").catch(() => "");
      const available = /MemAvailable:\s+(\d+)/.exec(memory);
      const freeDisk = await statfs(dir);
      if (
        (available && Number(available[1]) * 1024 < 1_000_000_000) ||
        freeDisk.bavail * freeDisk.bsize < 1_000_000_000
      )
        throw new Error(
          "Paused: less than 1GB memory/disk headroom; rerun to resume",
        );
      const g = state.games.find((g) => g.id === job.id),
        e = es[g.qid];
      const projected = () =>
        JSON.stringify([
          g.title,
          g.aliases,
          g.description,
          g.platforms,
          g.genres,
          g.release_year,
          g.image_url,
          g.trailer_url,
          g.screenshot_urls,
          g.provenance.cover?.url,
        ]);
      const before = projected();
      const issueCount = g.issues.length;
      deadline = Date.now() + 90000;
      if (!mediaOnly) {
        job.attempts++;
        job.startedAt = new Date().toISOString();
        job.status = "collecting";
      }
      await save();
      try {
        if (command !== "apply-review" && (!e || e.missing !== undefined))
          throw new Error("Missing Wikidata identity");
        if (!mediaOnly) Object.assign(g, metadataPatch(g, e, label));
        if (command !== "refresh") {
          const requestsBefore = state.requests,
            bytesBefore = state.bytes;
          const mediaIO = {
            get: mediaGet,
            // CATALOG_SKIP_GALLERY=1: bulk collection of new identities fills the four
            // minimum fields first; `refine` adds the gallery later.
            ...(process.env.CATALOG_SKIP_GALLERY === "1" && command === "collect" ? {} : {
            publishScreenshot: async (candidate, bytes) => {
              const folder = resolve(dir, "screenshots", g.id);
              await mkdir(folder, { recursive: true });
              await atomic(resolve(folder, candidate.sha256 + ".webp"), bytes);
              return `/api/local-catalog/${g.id}/screenshots/${candidate.sha256}`;
            } }),
            publishCover: async (candidate, bytes) => {
              if (g.image_url) {
                const file = `${g.id}.before-${Date.now()}.webp`;
                await copyFile(
                  resolve(dir, "covers", g.id + ".webp"),
                  resolve(dir, "covers", file),
                );
                (g.provenance.coverHistory ||= []).push({
                  ...g.provenance.cover,
                  file,
                  revision: g.revision,
                  replacedAt: new Date().toISOString(),
                });
              }
              await atomic(resolve(dir, "covers", g.id + ".webp"), bytes);
              g.image_url = `/api/local-catalog/${g.id}/cover`;
              g.provenance.cover = candidate;
              delete g.provenance.coverFile; // optimize-media measured the replaced file
            },
          };
          const media = command === "apply-review"
            ? await reviewModule.applyReviewDecision(g, reviewDecisions.get(g.id), mediaIO)
            : await improveMedia(g, e, mediaIO);
          if (command !== "apply-review") g.provenance.mediaRefinement = {
            ...media,
            networkRequests: state.requests - requestsBefore,
            bytes: state.bytes - bytesBefore,
          };
          g.issues.push(...media.issues);
          if (mediaOnly) {
            // Media-only refinement must not change metadata schedules or collection jobs.
            g.readiness = readiness(g);
            if (projected() !== before)
              g.revision = (Number(g.revision) || 1) + 1;
            g.issues = [...new Set(g.issues)].slice(-20);
            await save();
            console.log(
              JSON.stringify({
                title: g.title,
                refinement: media,
                revision: g.revision,
              }),
            );
            continue;
          }
        }
        if (command === "collect") {
          const covers = [];
          const appids = [...new Set(values(e, "P1733"))];
          if ((!g.image_url || !g.description) && appids.length === 1) {
            try {
              const appid = appids[0],
                store = (
                  await json(
                    `https://store.steampowered.com/api/appdetails?appids=${appid}&l=brazilian`,
                  )
                )[appid];
              if (
                !store?.success ||
                store.data.type !== "game" ||
                !compatibleTitle(g.title, store.data.name, g.aliases)
              )
                throw new Error(
                  `Steam identity mismatch: ${store?.data?.name || "missing"}`,
                );
              const data = store.data,
                source = `https://store.steampowered.com/app/${appid}/`;
              g.provenance.steam = { appid, title: data.name, source };
              // The current store header avoids stale Early Access art on guessed library URLs.
              if (data.header_image)
                covers.push({
                  url: data.header_image,
                  source,
                  kind: "Arte da loja Steam",
                  review: "automatic-current-store",
                });
              if (
                !g.description &&
                data.short_description &&
                !(g.provenance.rejectedSynopses || []).some(
                  (s) => s.source === source,
                )
              ) {
                setCollectedSynopsis(g, clean(data.short_description), {
                  source,
                  method: "Descrição curta da loja Steam, sem reescrita",
                });
              }
            } catch (err) {
              g.issues.push(err.message);
            }
          }
          if (appids.length > 1)
            g.issues.push("Mais de um Steam ID: edição requer revisão");
          let officials = values(e, "P856").filter(
            (url) => typeof url === "string" && !/\.co\.jp|\/jp\//.test(url),
          );
          const nintendo = [...new Set(values(e, "P12418"))];
          // Product-specific Nintendo IDs outlive old promotional microsites.
          if (nintendo.length === 1)
            officials.unshift(
              `https://www.nintendo.com/en-gb/Games/-${nintendo[0]}.html`,
            );
          // A stale promotional URL must not prevent trying another declared official source.
          // Two pages maximum, sequentially, inside the existing per-game deadline.
          for (const official of [...new Set(officials)].slice(0, 2)) {
            if (g.image_url && g.trailer_url && g.description) break;
            try {
              const beforeCandidates = covers.length;
              const beforeDescription = g.description;
              const r = await get(official.replace(/^http:/, "https:")),
                html = r.bytes.toString(),
                img = meta(html, "og:image");
              const pageTitle =
                pageIdentity(html, g) ||
                clean(
                  meta(html, "og:title") ||
                    /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1],
                );
              g.provenance.officialPageTitle = pageTitle;
              // An OG image alone can be a publisher logo or a different game.
              if (
                img &&
                officialPageMatches(g.title, pageTitle, g.aliases) &&
                !(g.provenance.rejectedCovers || []).some(
                  (c) => c.url === new URL(clean(img), r.url).href,
                )
              )
                covers.push({
                  url: new URL(clean(img), r.url).href,
                  source: r.url,
                  kind: "Arte da página oficial",
                  review: "candidate",
                });
              else if (img)
                g.issues.push(
                  "Arte oficial não selecionada: título da página ou revisão anterior incompatível",
                );
              const synopsis = clean(
                meta(html, "og:description") || meta(html, "description"),
              );
              if (
                !g.description &&
                officialSynopsisMatches(
                  g.title,
                  pageTitle,
                  synopsis,
                  g.aliases,
                ) &&
                !(g.provenance.rejectedSynopses || []).some(
                  (s) => s.source === r.url,
                )
              ) {
                setCollectedSynopsis(g, synopsis, {
                  source: r.url,
                  method: "Resumo da página oficial; sem reescrita",
                });
              }
              if (
                covers.length > beforeCandidates ||
                g.description !== beforeDescription
              )
                break;
            } catch (err) {
              g.issues.push(`${official}: ${err.message}`);
            }
          }
          if (!g.image_url) {
            for (const candidate of covers
              .filter(
                (c) =>
                  !(g.provenance.rejectedCovers || []).some(
                    (old) => old.url === c.url,
                  ),
              )
              .slice(0, 3)) {
              try {
                const r = await get(candidate.url, 8_000_000),
                  decoder = sharp(r.bytes, { limitInputPixels: 24_000_000 }),
                  d = await decoder.metadata();
                if (Math.min(d.width || 0, d.height || 0) < 200)
                  throw new Error(`Image too small: ${d.width}x${d.height}`);
                const { bytes: image, stored } = await encodeCover(decoder);
                await atomic(resolve(dir, "covers", g.id + ".webp"), image);
                g.image_url = `/api/local-catalog/${g.id}/cover`;
                g.provenance.cover = {
                  ...candidate,
                  width: d.width,
                  height: d.height,
                  ...stored,
                  bytes: image.length,
                };
                break;
              } catch (err) {
                g.issues.push(err.message);
              }
            }
          }
          // Local inspection fallback, not a license grant: a Wikipedia page's lead image.
          if ((!g.image_url || !g.description) && e.sitelinks?.enwiki?.title) {
            try {
              const title = e.sitelinks.enwiki.title;
              const r = await json(
                "https://en.wikipedia.org/w/api.php?" +
                  new URLSearchParams({
                    action: "query",
                    format: "json",
                    titles: title,
                    prop: "pageimages|extracts|pageprops",
                    ppprop: "wikibase_item",
                    redirects: "1",
                    exintro: "1",
                    explaintext: "1",
                    exsentences: "3",
                    piprop: "original|thumbnail",
                    pithumbsize: "720",
                    pilicense: "any",
                  }),
              );
              const page = Object.values(r.query?.pages || {})[0],
                url = page?.thumbnail?.source || page?.original?.source;
              g.provenance.wikipedia = {
                requestedTitle: title,
                resolvedTitle: page?.title || null,
                qid: page?.pageprops?.wikibase_item || null,
                redirects: r.query?.redirects || [],
              };
              if (!wikipediaArticleMatches(g.qid, page, r.query?.redirects))
                throw new Error(
                  "Wikipedia article missing or identity mismatch",
                );
              if (!g.image_url && !url)
                g.issues.push("Wikipedia pageimage absent in response");
              const article = `https://en.wikipedia.org/wiki/${encodeURIComponent((page.title || title).replaceAll(" ", "_"))}`;
              if (
                !g.description &&
                page?.extract &&
                !(g.provenance.rejectedSynopses || []).some(
                  (s) => s.source === article,
                )
              ) {
                setCollectedSynopsis(g, clean(page.extract).slice(0, 3500), {
                  source: article,
                  method: "Extrato introdutório da Wikipédia; sem reescrita",
                  license: "CC BY-SA 4.0",
                  attribution: "Wikipedia contributors",
                  history: article + "?action=history",
                });
              }
              if (
                !g.image_url &&
                url &&
                !(g.provenance.rejectedCovers || []).some(
                  (old) => old.url === url,
                )
              ) {
                const b = await get(url, 8_000_000),
                  d = sharp(b.bytes, { limitInputPixels: 24_000_000 }),
                  m = await d.metadata();
                if (!wikipediaImageUsable(m.width, m.height, url))
                  throw new Error(
                    `Wikipedia image too small: ${m.width}x${m.height}`,
                  );
                const { bytes: image, stored } = await encodeCover(d);
                await atomic(resolve(dir, "covers", g.id + ".webp"), image);
                g.image_url = `/api/local-catalog/${g.id}/cover`;
                g.provenance.cover = {
                  source: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
                  url,
                  kind: "Imagem principal da Wikipédia",
                  review: "candidate-rights-pending",
                  width: m.width,
                  height: m.height,
                  ...stored,
                  bytes: image.length,
                };
              }
            } catch (err) {
              g.issues.push(err.message);
            }
          }
        }
        const transient = g.issues
          .slice(issueCount)
          .some((s) =>
            /HTTP (429|503|502|504)|timeout|timed out|abort|fetch failed|Deadline\/cooldown/i.test(
              s,
            ),
          );
        g.issues = [...new Set(g.issues)].slice(-20);
        g.readiness = readiness(g);
        job.status = g.readiness;
        if (stopping && g.readiness !== "ready") job.status = "queued";
        if (g.readiness !== "ready" && transient && job.attempts < 8) {
          job.status = "retry";
          job.nextAttemptAt = new Date(
            Date.now() + Math.min(86400000, 60000 * 2 ** job.attempts),
          ).toISOString();
        }
        job.nextMetadataAt = nextCheck(g);
        job.finishedAt = new Date().toISOString();
        job.lastError = null;
      } catch (err) {
        if (mediaOnly) {
          g.issues = [
            ...new Set([...g.issues, `Media refinement: ${err.message}`]),
          ].slice(-20);
        } else {
          job.status = "retry";
          job.lastError = err.message;
          job.nextAttemptAt = new Date(
            Date.now() + Math.min(86400000, 60000 * 2 ** job.attempts),
          ).toISOString();
        }
      }
      if (projected() !== before) g.revision = (Number(g.revision) || 1) + 1;
      await save();
      console.log(
        JSON.stringify({
          title: g.title,
          status: job.status,
          cover: !!g.image_url,
          trailer: !!g.trailer_url,
          issues: g.issues.length,
        }),
      );
    }
    console.log(JSON.stringify(state.stats));
  }
} finally {
  await unlink(lock);
}
