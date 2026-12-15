import { coverAspect, withCoverAspect } from "@clube-do-jogo/domain/catalog-cover";
import { POPULARITY_MAX } from "@clube-do-jogo/domain/catalog-popularity";
import { projectRecord } from "../../apps/web/src/lib/file-catalog.ts";

export const CGDB_SCHEMA = "cgdb";
const SCHEMA_NAME = /^cgdb(?:_[a-z0-9]+)*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEDIA_KEY = /^catalog\/(?:covers|screenshots)\/[0-9a-f]{64}\.webp$/;
const QID = /^Q[1-9]\d*$/;

export function assertCatalogSchema(name) {
  if (typeof name !== "string" || !SCHEMA_NAME.test(name))
    throw new Error(`Schema recusado: "${name}". O carregador só escreve em um schema de catálogo (cgdb ou cgdb_<nome>).`);
  return name;
}

export function catalogMediaBase(value, { allowHttp = false } = {}) {
  let url;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    throw new Error("Informe a URL pública da mídia do catálogo (MEDIA_PUBLIC_URL/catalog).");
  }
  if (url.username || url.password || url.search || url.hash || !url.pathname.replace(/\/+$/, "").endsWith("/catalog"))
    throw new Error(`URL de mídia inválida: ${url.href}. Ela deve terminar em /catalog, sem query.`);
  if (url.protocol !== "https:" && !(allowHttp && url.protocol === "http:"))
    throw new Error(`URL de mídia precisa ser https: ${url.href}`);
  return url.href.replace(/\/+$/, "");
}

export function mediaUrl(base, key) {
  if (typeof key !== "string" || !MEDIA_KEY.test(key)) return null;
  return `${base}/${key.slice("catalog/".length)}`;
}

function localCoverId(url) {
  const match = /^\/api\/local-catalog\/([0-9a-f-]{36})\/cover(?:\?.*)?$/i.exec(url || "");
  return match ? match[1].toLowerCase() : null;
}

function localScreenshot(url) {
  const match = /^\/api\/local-catalog\/([0-9a-f-]{36})\/screenshots\/([0-9a-f]{64})$/i.exec(url || "");
  return match ? { id: match[1].toLowerCase(), hash: match[2].toLowerCase() } : null;
}

export function buildRelease({ games, manifest, mediaBase }) {
  if (!Array.isArray(games)) throw new Error("catalog.json sem a lista de jogos.");
  const published = manifest && typeof manifest.games === "object" && manifest.games ? manifest.games : {};
  const rows = [];
  const problems = [];
  const skipped = {};
  const seenIds = new Set();
  const seenQids = new Map();
  const skip = (reason) => {
    skipped[reason] = (skipped[reason] || 0) + 1;
  };

  for (const record of games) {
    if (!record || typeof record.id !== "string" || !UUID.test(record.id)) {
      problems.push(`registro sem id válido: ${JSON.stringify(record?.id)}`);
      continue;
    }
    const id = record.id.toLowerCase();
    if (seenIds.has(id)) {
      problems.push(`${id}: id repetido no catalog.json`);
      continue;
    }
    seenIds.add(id);
    const legacy = record.readiness === "legacy";
    if (record.readiness !== "ready" && !legacy) {
      skip(String(record.readiness || "sem readiness"));
      continue;
    }
    const game = projectRecord(record, { legacy });
    if (!game) {
      skip(legacy ? "legacy incompleto" : "ready incompleto");
      continue;
    }
    const label = `${id} (${game.title})`;
    const media = published[id] || {};

    let image_url = game.image_url;
    if (image_url) {
      if (localCoverId(image_url) !== id) problems.push(`${label}: capa fora do formato local: ${image_url}`);
      const aspect = coverAspect(image_url);
      image_url = mediaUrl(mediaBase, media.cover);
      if (!image_url) problems.push(`${label}: capa sem objeto publicado no manifesto`);
      else image_url = withCoverAspect(image_url, aspect ? String(aspect) : null);
    }
    const screenshot_urls = [];
    for (const url of game.screenshot_urls) {
      const shot = localScreenshot(url);
      const published = shot && shot.id === id ? mediaUrl(mediaBase, media.screenshots?.[shot.hash]) : null;
      if (published) screenshot_urls.push(published);
      else problems.push(`${label}: screenshot sem objeto publicado no manifesto (${url})`);
    }

    const externalIds = [];
    if (typeof record.qid === "string" && QID.test(record.qid)) {
      const other = seenQids.get(record.qid);
      if (other) problems.push(`${label}: ${record.qid} já pertence a ${other}`);
      else {
        seenQids.set(record.qid, id);
        externalIds.push({
          provider: "wikidata",
          external_id: record.qid,
          source_url: `https://www.wikidata.org/wiki/${record.qid}`,
        });
      }
    }

    const priority = Number(record.priority);
    const popularity = Number(record.popularity);
    rows.push({
      id,
      title: game.title,
      aliases: game.aliases,
      priority: Number.isFinite(priority) ? priority : 0,
      popularity: Number.isFinite(popularity) ? Math.min(POPULARITY_MAX, Math.max(0, popularity)) : 0,
      listed: !legacy,
      revision: game.revision,
      payload: { ...game, id, image_url, screenshot_urls },
      externalIds,
    });
  }

  return {
    rows,
    problems,
    skipped,
    stats: {
      records: games.length,
      release: rows.length,
      listed: rows.filter((row) => row.listed).length,
      legacy: rows.filter((row) => !row.listed).length,
      withCover: rows.filter((row) => row.payload.image_url).length,
      announced: rows.filter((row) => row.payload.announced_at).length,
      awaitingRelease: rows.filter((row) => row.payload.awaiting_release).length,
      screenshots: rows.reduce((total, row) => total + row.payload.screenshot_urls.length, 0),
      externalIds: rows.reduce((total, row) => total + row.externalIds.length, 0),
    },
  };
}

export function chunks(list, size) {
  const out = [];
  for (let start = 0; start < list.length; start += size) out.push(list.slice(start, start + size));
  return out;
}

const normalizeTitle = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const referenceTotal = (refs) =>
  Object.values(refs && typeof refs === "object" ? refs : {}).reduce(
    (total, value) => total + (Number.isFinite(Number(value)) ? Number(value) : 0),
    0,
  );

export function planProductionLinks(entries) {
  if (!Array.isArray(entries)) throw new Error("mapping.json sem a lista entries.");
  const problems = [];
  const byCatalog = new Map();
  const seenGames = new Set();
  for (const entry of entries) {
    if (entry?.kind !== "game") continue;
    const gameId = String(entry.productionId || "").toLowerCase();
    const catalogId = String(entry.cgdbId || "").toLowerCase();
    if (!UUID.test(gameId)) {
      problems.push(`${entry.key}: productionId inválido`);
      continue;
    }
    if (entry.status !== "matched" || !UUID.test(catalogId)) {
      problems.push(`${entry.key} (${entry.title}): sem jogo do CGDB (status ${entry.status})`);
      continue;
    }
    if (seenGames.has(gameId)) {
      problems.push(`${entry.key}: jogo de produção repetido no mapeamento`);
      continue;
    }
    seenGames.add(gameId);
    const candidate = {
      gameId,
      catalogId,
      title: entry.title,
      catalogTitle: entry.cgdbTitle,
      references: referenceTotal(entry.refs),
    };
    byCatalog.set(catalogId, [...(byCatalog.get(catalogId) || []), candidate]);
  }

  const links = [];
  const held = [];
  for (const candidates of byCatalog.values()) {
    const ranked = [...candidates].sort(
      (a, b) =>
        Number(normalizeTitle(b.title) === normalizeTitle(b.catalogTitle)) -
          Number(normalizeTitle(a.title) === normalizeTitle(a.catalogTitle)) ||
        b.references - a.references ||
        a.gameId.localeCompare(b.gameId),
    );
    const [primary, ...rest] = ranked;
    links.push(primary);
    for (const other of rest) held.push({ ...other, primaryGameId: primary.gameId });
  }
  links.sort((a, b) => a.gameId.localeCompare(b.gameId));
  held.sort((a, b) => a.gameId.localeCompare(b.gameId));
  return { links, held, problems };
}
