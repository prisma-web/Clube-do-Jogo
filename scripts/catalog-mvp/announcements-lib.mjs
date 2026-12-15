import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ANNOUNCEMENT_WINDOW_DAYS, isRecentAnnouncement } from "../../packages/domain/src/announcement.ts";
import { shiftDay } from "../../packages/domain/src/dates.ts";
import { partialDate } from "../../packages/domain/src/release-date.ts";
import { releaseRows, sitelinkCount, values } from "../catalog-pilot/model.mjs";
import { admissibleIdentity, gameKinds } from "../catalog-priority/identity-policy.mjs";
import { identity } from "../catalog-priority/rank.mjs";
import { announcementFor, projectionFingerprint, releasePending } from "./policy.mjs";
import { catalogPopularity } from "../../packages/domain/src/catalog-popularity.ts";

const QID = /^Q[1-9]\d*$/;
export const ANNOUNCEMENT_LANE = "announcement";
export const CREATED_LOOKBACK_YEARS = 2;

export const createdPath = (dir, qid) => resolve(dir, "cache/created", `${qid}.json`);

export async function readCreated(dir, qid) {
  if (!QID.test(String(qid || ""))) return null;
  try {
    const cached = JSON.parse(await readFile(createdPath(dir, qid), "utf8"));
    return typeof cached?.created === "string" ? cached.created : null;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

const today = (now) => now.toISOString().slice(0, 10);
const currentYear = (now) => now.getUTCFullYear();

export function unsettledRelease(game, now = new Date()) {
  if (!Number.isInteger(game?.release_year)) return true;
  return game.release_year >= currentYear(now) - 1;
}

export function refreshScope(game, now = new Date()) {
  if (!game?.qid || !["ready", "review"].includes(game.readiness)) return false;
  return unsettledRelease(game, now) ||
    isRecentAnnouncement({ announced_at: game.announcement?.at ?? null }, today(now), shiftDay(today(now), -ANNOUNCEMENT_WINDOW_DAYS.list));
}

export function needsCreatedDate(game, entity, now = new Date()) {
  if (!game?.qid || !entity || (entity.claims?.P6949 || []).length) return false;
  const earliest = (game.releases || []).flatMap(partialDate).sort()[0];
  return !earliest || Number(earliest.slice(0, 4)) >= currentYear(now) - CREATED_LOOKBACK_YEARS;
}

export function applySignals(game, entity, created = null, now = new Date()) {
  const before = projectionFingerprint(game);
  const popularityBefore = game.popularity;
  const announcement = announcementFor(entity, game.releases || [], created);
  const previous = game.announcement;
  game.announcement = announcement
    ? previous?.at === announcement.at && previous?.source === announcement.source
      ? previous
      : { ...announcement, checkedAt: now.toISOString() }
    : null;
  game.releasePending = releasePending(entity, game.releases || [], today(now));
  game.popularity = catalogPopularity({ sitelinks: sitelinkCount(entity) });
  const projected = projectionFingerprint(game) !== before;
  if (projected) game.revision = (Number(game.revision) || 1) + 1;
  return { projected, popularity: game.popularity !== popularityBefore };
}

export function entityTitle(entity) {
  return entity?.labels?.en?.value || entity?.labels?.mul?.value || entity?.labels?.["pt-br"]?.value || entity?.labels?.pt?.value || null;
}

export function admissibleAnnouncement(entity) {
  return admissibleIdentity({
    instanceOf: values(entity, "P31").map((v) => v.id),
    platforms: values(entity, "P400").map((v) => v.id),
  });
}

export function announcementQuery(start, end) {
  const kinds = [...gameKinds].map((id) => `wd:${id}`).join(" ");
  return `SELECT DISTINCT ?game ?date ?links WHERE {
  VALUES ?kind { ${kinds} }
  ?game p:P6949 ?statement .
  ?statement psv:P6949 [ wikibase:timeValue ?date ; wikibase:timePrecision ?precision ] ; wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank && ?precision >= 10)
  FILTER(?date >= "${start}T00:00:00Z"^^xsd:dateTime && ?date <= "${end}T23:59:59Z"^^xsd:dateTime)
  ?game wdt:P31 ?kind ; wikibase:sitelinks ?links .
}`;
}

export function newItemsQuery(afterQid, start) {
  const kinds = [...gameKinds].map((id) => `wd:${id}`).join(" ");
  return `SELECT DISTINCT ?game ?links WHERE {
  VALUES ?kind { ${kinds} }
  ?game wdt:P31 ?kind ; wikibase:sitelinks ?links .
  FILTER(xsd:integer(STRAFTER(STR(?game), "/entity/Q")) > ${Number(afterQid)})
  FILTER EXISTS { ?game p:P577 ?release }
  FILTER NOT EXISTS { ?game wdt:P577 ?earlier FILTER(?earlier < "${start}T00:00:00Z"^^xsd:dateTime) }
}`;
}

export function lastQidCreatedBefore(createdDates, start) {
  let best = 0;
  for (const { qid, created } of createdDates) {
    const number = Number(String(qid).slice(1));
    if (QID.test(qid) && typeof created === "string" && created.slice(0, 10) < start && number > best) best = number;
  }
  return best;
}

export const NOTABLE_STUDIO_SITELINKS = 3;

export const studioIds = (entity) => [...values(entity, "P178"), ...values(entity, "P123")].map((v) => v.id).filter((id) => QID.test(id || ""));

export function notableNewItem(candidate, entity, studios = {}) {
  if (candidate.via === "wikidata-p6949" || sitelinkCount(entity) > 0) return true;
  if (values(entity, "P144").length || values(entity, "P179").length) return true;
  return studioIds(entity).some((id) => sitelinkCount(studios[id]) >= NOTABLE_STUDIO_SITELINKS);
}

export function planAdmissions({ candidates, entities, studios = {}, index, games, now = new Date() }) {
  const known = new Set([...index.games.map((row) => row.qid), ...games.map((game) => game.qid)]);
  const rows = [];
  const skipped = [];
  for (const candidate of candidates) {
    if (known.has(candidate.qid)) continue;
    const entity = entities[candidate.qid];
    const title = entityTitle(entity);
    if (!entity || entity.missing !== undefined || entity.redirects) {
      skipped.push({ qid: candidate.qid, reason: "sem item no Wikidata" });
      continue;
    }
    if (entity.id !== candidate.qid) {
      skipped.push({ qid: candidate.qid, reason: `redireciona para ${entity.id}` });
      continue;
    }
    if (!title) {
      skipped.push({ qid: candidate.qid, reason: "sem rótulo em inglês ou português" });
      continue;
    }
    if (!admissibleAnnouncement(entity)) {
      skipped.push({ qid: candidate.qid, title, reason: "sem plataforma ou não é um jogo" });
      continue;
    }
    if (!notableNewItem(candidate, entity, studios)) {
      skipped.push({ qid: candidate.qid, title, reason: "item novo sem sitelink nem estúdio com página" });
      continue;
    }
    if (!announcementFor(entity, releaseRows(entity, (id) => id), candidate.via === "wikidata-created" ? candidate.date : null)) {
      skipped.push({ qid: candidate.qid, title, reason: "já lançado quando entrou no Wikidata" });
      continue;
    }
    known.add(candidate.qid);
    rows.push({
      qid: candidate.qid,
      id: identity(candidate.qid),
      title,
      aliases: [],
      signals: { sitelinks: sitelinkCount(entity), announcedAt: candidate.date, announcedVia: candidate.via },
      lane: ANNOUNCEMENT_LANE,
      rank: index.games.length + rows.length + 1,
      priority: 0,
      identitySource: `https://www.wikidata.org/wiki/${candidate.qid}`,
      identityCheckedAt: now.toISOString(),
    });
  }
  return { rows, skipped };
}

