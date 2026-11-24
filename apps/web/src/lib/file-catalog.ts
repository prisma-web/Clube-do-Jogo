import {
  readFile,
  stat,
  mkdir,
  writeFile,
  link,
  unlink,
  realpath,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { CatalogClient, CatalogGame } from "@clube/catalog-contracts";
import { searchRank } from "@clube-do-jogo/domain/search";

type RecordValue = Record<string, unknown>;
export interface FileCatalogSnapshot {
  schema: number;
  games: Array<RecordValue & { id: string }>;
  stats: RecordValue;
  jobs?: Array<{ id: string; status?: string }>;
}
export const fileCatalogId = (id: string) =>
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
export const fileCatalogScreenshotHash = (hash: string) =>
  /^[a-f0-9]{64}$/.test(hash);
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
const numberOrNull = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** Local gallery URLs are owned by one game, never arbitrary remote URLs or paths. */
export function fileCatalogScreenshots(
  record: FileCatalogSnapshot["games"][number],
) {
  if (!fileCatalogId(record.id)) return [];
  const prefix = `/api/local-catalog/${record.id}/screenshots/`;
  return [
    ...new Set(
      strings(record.screenshot_urls).filter(
        (url) =>
          url.startsWith(prefix) &&
          fileCatalogScreenshotHash(url.slice(prefix.length)),
      ),
    ),
  ].slice(0, 5);
}

export async function readFileCatalogScreenshot(
  directory: string,
  record: FileCatalogSnapshot["games"][number],
  hash: string,
) {
  if (
    !fileCatalogScreenshotHash(hash) ||
    !fileCatalogScreenshots(record).includes(
      `/api/local-catalog/${record.id}/screenshots/${hash}`,
    )
  )
    return null;
  try {
    const root = await realpath(directory);
    const expected = resolve(root, "screenshots", record.id, `${hash}.webp`);
    if ((await realpath(expected)) !== expected) return null;
    const info = await stat(expected);
    if (!info.isFile() || info.size > 2_000_000) return null;
    return await readFile(expected);
  } catch (error) {
    if (
      ["ENOENT", "ENOTDIR"].includes(
        (error as NodeJS.ErrnoException).code || "",
      )
    )
      return null;
    throw error;
  }
}

export interface FileCatalogEdition {
  title: string;
  /** Local URL: /api/local-catalog/<game>/cover?edition=<sha256>. */
  cover: string;
  hash: string;
}
/**
 * Edition covers of a paired release ("Pokémon Ruby and Sapphire" is one entry).
 * Only local, content-addressed covers of this game count; fewer than two is no bundle.
 */
export function fileCatalogEditions(
  record: FileCatalogSnapshot["games"][number],
): FileCatalogEdition[] {
  if (!fileCatalogId(record.id) || !Array.isArray(record.editions)) return [];
  const prefix = `/api/local-catalog/${record.id}/cover?edition=`;
  const editions = (record.editions as unknown[]).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const { title, cover } = entry as { title?: unknown; cover?: unknown };
    if (typeof title !== "string" || !title.trim() || typeof cover !== "string")
      return [];
    const hash = cover.startsWith(prefix) ? cover.slice(prefix.length) : "";
    return fileCatalogScreenshotHash(hash) ? [{ title, cover, hash }] : [];
  });
  return editions.length >= 2 ? editions.slice(0, 5) : [];
}

/** `key` is the edition's hash or its position in `editions` (GameCover uses positions). */
export async function readFileCatalogEdition(
  directory: string,
  record: FileCatalogSnapshot["games"][number],
  key: string,
) {
  const editions = fileCatalogEditions(record);
  const edition = /^[0-4]$/.test(key)
    ? editions[Number(key)]
    : editions.find((entry) => entry.hash === key);
  if (!edition) return null;
  try {
    const root = await realpath(directory);
    const expected = resolve(root, "editions", record.id, `${edition.hash}.webp`);
    if ((await realpath(expected)) !== expected) return null;
    const info = await stat(expected);
    if (!info.isFile() || info.size > 2_000_000) return null;
    return await readFile(expected);
  } catch (error) {
    if (
      ["ENOENT", "ENOTDIR"].includes(
        (error as NodeJS.ErrnoException).code || "",
      )
    )
      return null;
    throw error;
  }
}

/**
 * Cover URL with the presentation hints GameCover reads (see lib/catalog-cover.ts):
 * `editions=N` for a paired release, `fit=contain` for landscape or square art.
 * Consumers that ignore the query still get the main cover.
 */
export function fileCatalogCoverUrl(
  record: FileCatalogSnapshot["games"][number],
  version: string | number,
) {
  const query = new URLSearchParams({ v: String(version) });
  const editions = fileCatalogEditions(record).length;
  type Size = { width?: number; height?: number; storedWidth?: number; storedHeight?: number };
  const provenance = record.provenance as { cover?: Size; coverFile?: Size } | undefined;
  // The measured file first, then the size recorded at encoding, then the source size.
  const cover = provenance?.cover, file = provenance?.coverFile;
  const width = Number(file?.width || cover?.storedWidth || cover?.width);
  const height = Number(file?.height || cover?.storedHeight || cover?.height);
  if (editions) query.set("editions", String(editions));
  // Same threshold as shouldContain(): wider than ~5:6 would lose its logo to the crop.
  else if (width > 0 && height > 0 && width / height > 0.82)
    query.set("fit", "contain");
  return `/api/local-catalog/${record.id}/cover?${query}`;
}

/** One atomic worker snapshot; cache by file identity, not forever or per browser. */
export function createSnapshotReader(directory: string) {
  let cache: { signature: string; value: FileCatalogSnapshot } | undefined;
  let pending: Promise<FileCatalogSnapshot> | undefined;
  const load = async () => {
    const path = resolve(directory, "catalog.json");
    const info = await stat(path);
    if (info.size > 32_000_000)
      throw new Error("Catalog snapshot exceeds local bound");
    const signature = `${info.ino}:${info.mtimeMs}:${info.size}`;
    if (cache?.signature === signature) return cache.value;
    const value = JSON.parse(
      await readFile(path, "utf8"),
    ) as FileCatalogSnapshot;
    if (
      value.schema !== 1 ||
      !Array.isArray(value.games) ||
      value.games.length > 10000 ||
      !value.stats ||
      typeof value.stats !== "object" ||
      value.games.some(
        (g) => !g || typeof g !== "object" || !fileCatalogId(g.id),
      ) ||
      new Set(value.games.map((g) => g.id)).size !== value.games.length
    )
      throw new Error("Invalid local catalog snapshot");
    cache = { signature, value };
    return value;
  };
  // A cold grid must not parse the same large snapshot once for every cover.
  return () => {
    pending ||= load().finally(() => {
      pending = undefined;
    });
    return pending;
  };
}

const plainRecord = (value: unknown): value is RecordValue =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const synopsisText = (entry: unknown) =>
  plainRecord(entry) && typeof entry.text === "string" && entry.text.trim()
    ? entry.text
    : "";

/**
 * Synopsis the app shows. Same rule as scripts/catalog-mvp/synopses.mjs displaySynopsis:
 * the pt-BR text once a reviewer approved it, otherwise the original-language text the
 * collector took from its source (unless rejected). Snapshots without `synopses` keep
 * showing `description` unchanged.
 */
export function fileCatalogDescription(
  record: FileCatalogSnapshot["games"][number],
): string {
  const synopses = record.synopses;
  if (!plainRecord(synopses) || !plainRecord(synopses.languages))
    return typeof record.description === "string" ? record.description : "";
  const languages = synopses.languages;
  const pt = languages["pt-BR"];
  if (plainRecord(pt) && pt.status === "approved" && synopsisText(pt))
    return synopsisText(pt);
  const original =
    synopses.original === "pt-BR" || synopses.original === "en"
      ? languages[synopses.original]
      : undefined;
  return plainRecord(original) && original.status !== "rejected"
    ? synopsisText(original)
    : "";
}

/**
 * Legacy records keep games production referenced that the collector cannot make ready
 * (scripts/catalog-mvp/legacy-reconcile.mjs). They resolve by id, so votes, backlogs and
 * GOTY entries keep their game, but never appear in search or discovery.
 */
const legacyRecord = (record: FileCatalogSnapshot["games"][number]) =>
  record.readiness === "legacy" &&
  typeof record.title === "string" &&
  Boolean(record.title.trim());

function projectRecord(
  record: FileCatalogSnapshot["games"][number],
  { legacy = false }: { legacy?: boolean } = {},
): CatalogGame | null {
  const description = fileCatalogDescription(record);
  const asLegacy = legacy && legacyRecord(record);
  // Filling the four minimum fields is not equivalent to accepting a pending review.
  if (
    !asLegacy &&
    (record.readiness !== "ready" ||
    typeof record.title !== "string" ||
    !record.title.trim() ||
    !description.trim() ||
    !strings(record.platforms).length ||
    typeof record.image_url !== "string" ||
    !record.image_url)
  )
    return null;
  return {
    id: record.id,
    title: String(record.title),
    aliases: strings(record.aliases),
    description,
    release_year: numberOrNull(record.release_year),
    duration_hours: numberOrNull(record.duration_hours),
    average_rating: numberOrNull(record.average_rating),
    genres: strings(record.genres),
    platforms: strings(record.platforms),
    // Never return collection evidence, acquisition candidates, or filesystem paths.
    image_url:
      typeof record.image_url === "string" && record.image_url
        ? fileCatalogCoverUrl(record, Number(record.revision) || 1)
        : null,
    screenshot_urls: fileCatalogScreenshots(record),
    trailer_url:
      typeof record.trailer_url === "string" &&
      /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}(?:[?&].*)?$/.test(
        record.trailer_url,
      )
        ? record.trailer_url
        : null,
    revision:
      Number.isInteger(record.revision) && Number(record.revision) > 0
        ? Number(record.revision)
        : 1,
  };
}

interface FileCatalogOptions {
  genreAliases?: (genre: string) => string[];
  platformAliases?: (platform: string) => string[];
  now?: () => Date;
}

interface PriorityIdentity {
  id: string;
  title: string;
  aliases?: string[];
  qid?: string;
}
async function readPriorityRows(
  directory: string,
): Promise<PriorityIdentity[]> {
  try {
    const path = resolve(directory, "priority-index.json");
    if ((await stat(path)).size > 16_000_000)
      throw new Error("Priority index too large");
    const index = JSON.parse(await readFile(path, "utf8"));
    const rows = Array.isArray(index) ? index : index.games;
    if (
      !Array.isArray(rows) ||
      // The original 10k shortlist is a seed, not a cap that excludes curated additions.
      // Keep an explicit ceiling and the 16MB byte guard; populated snapshots stay capped at 10k.
      rows.length > 20_000 ||
      rows.some((row) => !row || !fileCatalogId(row.id))
    )
      throw new Error("Invalid priority index");
    return rows;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/** Existing pending-catalog UI contract; no collector launch or external calls. */
export function createFileCatalogRequests(directory: string) {
  const read = createSnapshotReader(directory);
  return async ({ id, query = "" }: { id?: string; query?: string }) => {
    const snapshot = await read();
    const published = new Set(
      snapshot.games.filter((game) => projectRecord(game)).map((game) => game.id),
    );
    const games = new Map(snapshot.games.map((game) => [game.id, game]));
    const jobs = new Map(
      (snapshot.jobs || []).map((job) => [job.id, job.status]),
    );
    const state = (gameId: string) => {
      if (published.has(gameId)) return "published";
      if (games.get(gameId)?.readiness === "review") return "manual_review";
      if (jobs.get(gameId) === "collecting") return "researching";
      if (jobs.get(gameId) === "retry") return "retryable_failure";
      return "queued";
    };
    const rows = await readPriorityRows(directory);
    if (id) {
      if (!fileCatalogId(id)) return [];
      const row = rows.find((game) => game.id === id) || games.get(id);
      return row ? [{ id, title: String(row.title), state: state(id) }] : [];
    }
    const term = normalize(query.trim());
    if (term.length < 2 || term.length > 120) return [];
    return rows
      .filter(
        (game) =>
          !published.has(game.id) &&
          [game.title || "", ...strings(game.aliases), game.qid || ""].some(
            (value) => normalize(value).includes(term),
          ),
      )
      .slice(0, 10)
      .map((game) => ({
        id: game.id,
        title: game.title,
        state: state(game.id),
      }));
  };
}

/** Local source adapter only. The web's normal authentication/projection/RLS remain in place. */
export function createFileCatalog(
  directory: string,
  options: FileCatalogOptions = {},
): CatalogClient {
  const read = createSnapshotReader(directory);
  const published = async () =>
    (await read()).games.flatMap((record, position) => {
      const game = projectRecord(record);
      return game ? [{ game, record, position }] : [];
    });
  // By id: published records and legacy records (references from production).
  const resolveById = async (id: string) => {
    if (!fileCatalogId(id)) return null;
    const record = (await read()).games.find((game) => game.id === id);
    return record ? projectRecord(record, { legacy: true }) : null;
  };
  const indexContains = async (id: string) => {
    if ((await read()).games.some((game) => game.id === id)) return true;
    return (await readPriorityRows(directory)).some((row) => row.id === id);
  };
  return {
    async search(query, search = {}) {
      const term = normalize(query.trim());
      const genre = search.genre
        ? (options.genreAliases?.(search.genre) || [search.genre]).map(
            normalize,
          )
        : [];
      const platforms = search.platform
        ? (options.platformAliases?.(search.platform) || [search.platform]).map(
            normalize,
          )
        : [];
      const year = (options.now?.() || new Date()).getUTCFullYear();
      // Relevance first (@clube-do-jogo/domain/search: exact, prefix, word start, substring, typo), then the chosen order.
      const ranks = new Map<string, number>();
      const rows = (await published()).filter(
        ({ game, record }) =>
          (!term ||
            (() => {
              const qid = String(record.qid || "");
              const rank = qid && normalize(qid) === term ? 0 : searchRank(query, [game.title, ...game.aliases]);
              if (rank !== null) ranks.set(game.id, rank);
              return rank !== null;
            })()) &&
          (!genre.length ||
            game.genres.some((g) =>
              genre.some((name) => normalize(g).includes(name)),
            )) &&
          (!platforms.length ||
            game.platforms.some((p) => platforms.includes(normalize(p)))) &&
          (!search.year || game.release_year === search.year) &&
          (search.sort !== "anticipated" ||
            (game.release_year !== null && game.release_year > year)),
      );
      rows.sort((a, b) => {
        const relevance = (ranks.get(a.game.id) ?? 0) - (ranks.get(b.game.id) ?? 0);
        if (relevance) return relevance;
        if (search.sort === "rated") {
          const difference =
            (b.game.average_rating ?? -Infinity) -
            (a.game.average_rating ?? -Infinity);
          if (!Number.isNaN(difference) && difference) return difference;
        }
        if (search.sort === "recent") {
          const difference =
            (b.game.release_year ?? 0) - (a.game.release_year ?? 0);
          if (difference) return difference;
        }
        return (
          (numberOrNull(b.record.priority) ?? 0) -
            (numberOrNull(a.record.priority) ?? 0) || a.position - b.position
        );
      });
      const offset = Math.max(0, Math.floor(search.offset || 0));
      const limit = Math.min(40, Math.max(1, Math.floor(search.limit || 24)));
      return rows.slice(offset, offset + limit).map(({ game }) => game);
    },
    get: resolveById,
    async request(id) {
      if (!fileCatalogId(id)) return "not_allowed";
      if (await resolveById(id)) return "published";
      if (!(await indexContains(id))) return "not_allowed";
      // Independent idempotent outbox: never race the collector by rewriting catalog.json.
      const requests = resolve(directory, "requests");
      await mkdir(requests, { recursive: true });
      const temporary = resolve(requests, `.${id}.${randomUUID()}.tmp`);
      try {
        await writeFile(
          temporary,
          JSON.stringify({
            schema: 1,
            gameId: id,
            requestedAt: new Date().toISOString(),
          }),
          { flag: "wx", mode: 0o600 },
        );
        // The final path becomes visible only after the complete record has been written.
        await link(temporary, resolve(requests, `${id}.json`));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      } finally {
        await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
        });
      }
      return "queued";
    },
  };
}
