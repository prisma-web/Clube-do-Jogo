import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  localCatalogDirectory,
  readLocalCatalog,
} from "@/lib/local-catalog";
import {
  buildRow,
  DECISION_STATUSES,
  hostOf,
  percent,
  synopsisCoverage,
  type Decision,
  type RawGame,
  type StudioRow,
} from "./studio-model";

type Snapshot = Awaited<ReturnType<typeof readLocalCatalog>>;
export type RunSummary = {
  file: string;
  id: string;
  provider: string;
  model: string;
  effort: string;
  games: number;
  startedAt: string;
  finishedAt: string;
  status: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
};
type DecisionIndex = {
  signature: string;
  byGame: Map<string, Decision[]>;
  runs: RunSummary[];
  files: number;
};
export type PilotOutput = {
  label: string;
  decisions: Map<string, Decision>;
  synopses: Map<string, { text: string; note?: string; model?: string }>;
  meta: Record<string, unknown>;
};

const MAX_JSON = 8_000_000;
async function readJson(path: string): Promise<unknown> {
  const info = await stat(path);
  if (!info.isFile() || info.size > MAX_JSON) throw Error(`oversized:${path}`);
  return JSON.parse(await readFile(path, "utf8"));
}
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const isDecision = (value: unknown): value is Decision =>
  Boolean(
    value &&
      typeof value === "object" &&
      typeof (value as Decision).gameId === "string" &&
      typeof (value as Decision).status === "string",
  );

export const dataDirectory = () => localCatalogDirectory();

let decisionCache: DecisionIndex | undefined;
/** Sidecars are immutable (`wx`), so the sorted file list is the cache key. */
export async function readDecisions(): Promise<DecisionIndex> {
  const reviewDir = join(dataDirectory(), "review");
  const names = (
    await readdir(reviewDir).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [] as string[];
      throw error;
    })
  )
    .filter((name) => /^decisions-\d+-[\w-]+\.json$/.test(name))
    .sort();
  const signature = names.join("|");
  if (decisionCache?.signature === signature) return decisionCache;
  const byGame = new Map<string, Decision[]>();
  const runs: RunSummary[] = [];
  for (const file of names) {
    try {
      const payload = record(await readJson(join(reviewDir, file)));
      const decisions = Array.isArray(payload.decisions)
        ? payload.decisions.filter(isDecision)
        : [];
      for (const decision of decisions) {
        const list = byGame.get(decision.gameId) || [];
        list.push({ ...decision, file });
        byGame.set(decision.gameId, list);
      }
      const execution = record(payload.execution);
      const usage = record(execution.usage);
      runs.push({
        file,
        id: text(execution.id),
        provider: text(execution.provider),
        model: text(execution.model),
        effort: text(execution.effort),
        games: decisions.length,
        startedAt: text(execution.startedAt),
        finishedAt: text(execution.finishedAt),
        status: text(execution.status) || "imported",
        inputTokens: num(usage.input_tokens),
        outputTokens: num(usage.output_tokens),
        costUsd:
          typeof execution.costUsd === "number" ? execution.costUsd : null,
      });
    } catch {
      // A malformed sidecar is skipped here; review.mjs import/audit reports it.
    }
  }
  decisionCache = { signature, byGame, runs, files: names.length };
  return decisionCache;
}

let auditCache:
  | { signature: string; value: Map<string, { fingerprint: string; reasons: string[] }>; createdAt: string }
  | undefined;
async function readAudit() {
  const path = join(dataDirectory(), "review", "audit.json");
  try {
    const info = await stat(path);
    const signature = `${info.mtimeMs}:${info.size}`;
    if (auditCache?.signature === signature) return auditCache;
    const payload = record(await readJson(path));
    const value = new Map<string, { fingerprint: string; reasons: string[] }>();
    for (const item of Array.isArray(payload.items) ? payload.items : []) {
      const entry = record(item);
      if (typeof entry.id === "string")
        value.set(entry.id, {
          fingerprint: text(entry.fingerprint),
          reasons: Array.isArray(entry.reasons)
            ? entry.reasons.filter((r): r is string => typeof r === "string")
            : [],
        });
    }
    auditCache = { signature, value, createdAt: text(payload.createdAt) };
    return auditCache;
  } catch {
    return null;
  }
}

let indexCache: { signature: string; size: number } | undefined;
async function priorityIndexSize() {
  const path = join(dataDirectory(), "priority-index.json");
  try {
    const info = await stat(path);
    const signature = `${info.mtimeMs}:${info.size}`;
    if (indexCache?.signature !== signature) {
      const games = record(JSON.parse(await readFile(path, "utf8"))).games;
      indexCache = { signature, size: Array.isArray(games) ? games.length : 0 };
    }
    return indexCache.size;
  } catch {
    return null;
  }
}

/** Optional pilot outputs: <pilot>/<label>/decisions.json and synopsis.json. */
let pilotCache: { signature: string; value: PilotOutput[] } | undefined;
export async function readPilots(): Promise<PilotOutput[]> {
  const root = resolve(
    process.env.CATALOG_PILOT_DIR || join(dataDirectory(), "pilot"),
  );
  let labels: string[];
  try {
    labels = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && /^[\w.-]{1,80}$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
  const stamps = await Promise.all(
    labels.map(async (label) => {
      const parts = await Promise.all(
        ["decisions.json", "synopsis.json", "summary.json"].map((file) =>
          stat(join(root, label, file)).then(
            (info) => `${info.mtimeMs}:${info.size}`,
            () => "-",
          ),
        ),
      );
      return `${label}=${parts.join(",")}`;
    }),
  );
  const signature = stamps.join("|");
  if (pilotCache?.signature === signature) return pilotCache.value;
  const value: PilotOutput[] = [];
  for (const label of labels) {
    const output: PilotOutput = {
      label,
      decisions: new Map(),
      synopses: new Map(),
      meta: {},
    };
    try {
      const payload = await readJson(join(root, label, "decisions.json"));
      const list = Array.isArray(payload)
        ? payload
        : record(payload).decisions;
      for (const decision of Array.isArray(list) ? list : [])
        if (isDecision(decision)) output.decisions.set(decision.gameId, decision);
      output.meta = { ...record(record(payload).execution) };
    } catch {
      /* optional */
    }
    try {
      const payload = record(await readJson(join(root, label, "synopsis.json")));
      for (const item of Array.isArray(payload.items) ? payload.items : []) {
        const entry = record(item);
        const synopsis = text(entry.synopsisPtBr) || text(entry.synopsis);
        if (typeof entry.gameId === "string" && synopsis)
          output.synopses.set(entry.gameId, {
            text: synopsis,
            note: text(entry.note) || undefined,
            model: text(entry.model) || undefined,
          });
      }
    } catch {
      /* optional */
    }
    try {
      output.meta = {
        ...output.meta,
        ...record(await readJson(join(root, label, "summary.json"))),
      };
    } catch {
      /* optional */
    }
    if (output.decisions.size || output.synopses.size) value.push(output);
  }
  pilotCache = { signature, value };
  return value;
}

type Derived = {
  key: string;
  snapshot: Snapshot;
  rows: StudioRow[];
  byId: Map<string, RawGame>;
  jobs: Map<string, string>;
};
let derivedCache: Derived | undefined;
/** Rows are derived once per catalog snapshot + decision set + audit file. */
export async function readStudio() {
  const [snapshot, decisions, audit] = await Promise.all([
    readLocalCatalog(),
    readDecisions(),
    readAudit(),
  ]);
  const key = `${decisions.signature}#${audit?.signature || "-"}`;
  if (derivedCache?.snapshot !== snapshot || derivedCache.key !== key) {
    const games = snapshot.games as RawGame[];
    const jobs = new Map(
      (snapshot.jobs || []).map((job) => [job.id, String(job.status || "")]),
    );
    const rows = games.map((game, index) => {
      const fromAudit = audit?.value.get(game.id);
      return buildRow(
        game,
        index,
        jobs.get(game.id) || "",
        decisions.byGame.get(game.id),
        fromAudit ? fromAudit.reasons : [],
      );
    });
    derivedCache = {
      key,
      snapshot,
      rows,
      byId: new Map(games.map((game) => [game.id, game])),
      jobs,
    };
  }
  return { ...derivedCache, decisions, audit };
}

const count = <T,>(items: T[], fn: (item: T) => boolean) =>
  items.reduce((total, item) => total + (fn(item) ? 1 : 0), 0);
function tally(values: string[], limit = 6) {
  const map = new Map<string, number>();
  for (const value of values) map.set(value, (map.get(value) || 0) + 1);
  const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, limit);
  const rest = sorted.slice(limit).reduce((total, [, n]) => total + n, 0);
  return rest ? [...head, ["outros", rest] as [string, number]] : head;
}

export async function dashboardData() {
  const studio = await readStudio();
  const { rows, byId, snapshot, decisions } = studio;
  const games = [...byId.values()];
  const populated = rows.filter(
    (row) => row.hasCover || row.language !== "none",
  );
  const reviewed = rows.filter((row) => row.llm);
  const llm = {
    reviewed: reviewed.length,
    byStatus: DECISION_STATUSES.map(
      (status) => [status, count(reviewed, (row) => row.llm!.status === status)] as const,
    ),
    applied: count(rows, (row) => Boolean(row.llm?.applied)),
    appliedEver: count(games, (game) =>
      (game.provenance?.llmRefinementHistory || []).some((entry) => entry.applied),
    ),
    applicationFailed: count(games, (game) =>
      (game.provenance?.llmRefinementHistory || []).some(
        (entry) => !entry.applied && (entry.issues?.length || 0) > 0,
      ),
    ),
    stale: count(rows, (row) => Boolean(row.llm?.stale)),
    pendingPopulated: count(populated, (row) => !row.llm),
    runs: decisions.runs,
  };
  const total = rows.length;
  type CoverageItem = { key: string; label: string; value: number; gap: string; filter?: Record<string, string> };
  const coverageItems: CoverageItem[] = [
    { key: "cover", label: "Capa", value: count(rows, (r) => r.hasCover), gap: "missing_cover" },
    {
      key: "portrait",
      label: "Capa vertical",
      value: count(rows, (r) => r.coverOrientation === "vertical"),
      gap: "",
      filter: { cover: "vertical" },
    },
    {
      key: "bundle",
      label: "Pacote de edições (lançamento em par)",
      value: count(rows, (r) => r.editionCount >= 2),
      gap: "",
      filter: { bundle: "yes" },
    },
    {
      key: "square",
      label: "Capa quadrada (caixa original)",
      value: count(rows, (r) => r.coverOrientation === "square" && r.editionCount < 2),
      gap: "",
      filter: { cover: "square" },
    },
    {
      key: "landscape",
      label: "Capa horizontal",
      value: count(rows, (r) => r.coverOrientation === "horizontal" && r.editionCount < 2),
      gap: "",
      filter: { cover: "horizontal" },
    },
    {
      key: "coverMeasured",
      label: "Capa medida pela passada de mídia",
      value: count(rows, (r) => r.compressed),
      gap: "",
      filter: { compression: "pending" },
    },
    { key: "synopsis", label: "Sinopse", value: count(rows, (r) => r.language !== "none"), gap: "missing_synopsis" },
    {
      key: "ptbr",
      label: "App exibe sinopse em pt-BR",
      value: count(rows, (r) => r.language === "pt"),
      gap: "synopsis_not_ptbr",
    },
    {
      key: "en",
      label: "Sinopse em inglês (qualquer estado)",
      value: count(rows, (r) => r.synopses.en !== null && r.synopses.en !== "rejected"),
      gap: "synopsis_en_missing",
    },
    { key: "screenshots", label: "5 screenshots", value: count(rows, (r) => r.galleryCount >= 5), gap: "gallery_below_five" },
    { key: "trailer", label: "Trailer", value: count(rows, (r) => r.hasTrailer), gap: "missing_trailer" },
    { key: "year", label: "Ano de lançamento", value: count(rows, (r) => r.year !== null), gap: "missing_year" },
    { key: "platforms", label: "Plataformas", value: count(rows, (r) => r.platforms.length > 0), gap: "missing_platforms" },
    {
      key: "genres",
      label: "Gêneros",
      value: count(games, (g) => Boolean(g.genres?.length)),
      gap: "missing_genres",
    },
    {
      key: "synopsisLicense",
      label: "Licença da sinopse registrada",
      value: count(games, (g) => Boolean(g.provenance?.synopsis?.license)),
      gap: "",
    },
    {
      key: "coverLicense",
      label: "Licença da capa registrada",
      value: count(games, (g) => Boolean(g.provenance?.cover?.license)),
      gap: "",
    },
  ];
  const coverage = coverageItems.map((item) => ({ ...item, percent: percent(item.value, total) }));
  const jobs = tally([...studio.jobs.values()], 8);
  return {
    total,
    indexSize: await priorityIndexSize(),
    stats: snapshot.stats as Record<string, unknown>,
    auditCreatedAt: studio.audit?.createdAt || "",
    readiness: (["ready", "review", "collected", "legacy"] as const).map(
      (state) => [state, count(rows, (row) => row.readiness === state)] as const,
    ),
    jobs,
    media: [3, 2, 1, 0].map(
      (version) => [version, count(rows, (row) => row.mediaVersion === version)] as const,
    ),
    llm,
    coverage,
    sources: {
      synopsis: tally(
        games
          .filter((g) => g.description?.trim())
          .map((g) => hostOf(g.provenance?.synopsis?.source) || "sem fonte"),
      ),
      cover: tally(
        games.filter((g) => g.image_url).map((g) => g.provenance?.cover?.kind || "sem tipo"),
      ),
      gallery: tally(
        games.flatMap((g) =>
          (g.provenance?.gallery || []).map((entry) => hostOf(entry.source) || "desconhecida"),
        ),
      ),
    },
    synopses: synopsisCoverage(games),
    pilots: await readPilots(),
  };
}
