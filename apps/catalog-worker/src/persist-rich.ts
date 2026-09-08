import type { PoolClient } from "pg";
import type {
  CatalogCandidate,
  RichCatalogDetails,
} from "../../../packages/catalog-contracts/src/index.ts";

const classificationFields: Array<[keyof RichCatalogDetails, string]> = [
  ["themes", "theme"],
  ["gameModes", "game_mode"],
  ["perspectives", "perspective"],
  ["playerModes", "player_mode"],
  ["ageRatings", "age_rating"],
  ["officialWebsites", "official_website"],
  ["stores", "store"],
  ["originalLanguages", "original_language"],
  ["supportedLanguages", "supported_language"],
  ["accessibility", "accessibility"],
  ["crossplay", "crossplay"],
  ["crossSave", "cross_save"],
  ["systemRequirements", "system_requirement"],
];
function dateValue(date: string | null, precision: string) {
  if (!date) return null;
  if (precision === "year" && /^\d{4}$/.test(date)) return `${date}-01-01`;
  if (precision === "month" && /^\d{4}-\d{2}$/.test(date)) return `${date}-01`;
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}
export async function persistRichCandidate(
  client: PoolClient,
  candidateId: string,
  candidate: CatalogCandidate,
  revision: number,
) {
  const details = candidate.game.details;
  if (!details) return;
  const gameId = candidate.game.id;
  await client.query(
    "INSERT INTO catalog_editorial_records(game_id,payload,revision) VALUES($1,$2,$3) ON CONFLICT(game_id) DO UPDATE SET payload=EXCLUDED.payload,revision=EXCLUDED.revision,updated_at=now()",
    [gameId, JSON.stringify(details), revision],
  );

  await client.query("DELETE FROM game_names WHERE game_id=$1", [gameId]);
  for (const name of details.names)
    await client.query(
      "INSERT INTO game_names(game_id,name,locale,kind,is_preferred) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
      [gameId, name.name, name.locale, name.kind, name.preferred],
    );
  await client.query("DELETE FROM game_releases WHERE game_id=$1", [gameId]);
  for (const release of details.releases)
    await client.query(
      "INSERT INTO game_releases(game_id,release_date,date_precision,platform,region,release_kind,release_status) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        gameId,
        dateValue(release.date, release.precision),
        release.precision,
        release.platform,
        release.region,
        release.kind,
        release.status,
      ],
    );

  await client.query("DELETE FROM game_company_roles WHERE game_id=$1", [
    gameId,
  ]);
  for (const company of details.companies) {
    const {
      rows: [saved],
    } = await client.query(
      "INSERT INTO catalog_companies(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id",
      [company.name],
    );
    await client.query(
      "INSERT INTO game_company_roles(game_id,company_id,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [gameId, saved.id, company.role],
    );
  }
  await client.query("DELETE FROM game_relations WHERE game_id=$1", [gameId]);
  for (const relation of details.relations)
    await client.query(
      "INSERT INTO game_relations(game_id,related_external_ref,relation) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [gameId, `${relation.title}|${relation.externalRef}`, relation.relation],
    );

  await client.query("DELETE FROM game_classifications WHERE game_id=$1", [
    gameId,
  ]);
  for (const [field, kind] of classificationFields)
    for (const value of details[field] as string[])
      await client.query(
        "INSERT INTO game_classifications(game_id,kind,value) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [gameId, kind, value],
      );
  for (const platform of candidate.game.platforms)
    await client.query(
      "INSERT INTO game_classifications(game_id,kind,value) VALUES($1,'platform',$2) ON CONFLICT DO NOTHING",
      [gameId, platform],
    );

  await client.query("DELETE FROM duration_estimates WHERE game_id=$1", [
    gameId,
  ]);
  for (const duration of details.durationEstimates)
    await client.query(
      "INSERT INTO duration_estimates(game_id,category,hours,low_hours,high_hours,sample_size,platform,edition,as_of,source_url,confidence) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
      [
        gameId,
        duration.category,
        duration.hours,
        duration.lowHours,
        duration.highHours,
        duration.sampleSize,
        duration.platform,
        duration.edition,
        duration.asOf,
        duration.sourceUrl,
        duration.confidence,
      ],
    );

  await client.query(
    "UPDATE field_assertions SET status='superseded' WHERE game_id=$1 AND status='accepted'",
    [gameId],
  );
  for (const evidence of candidate.evidence)
    await client.query(
      "INSERT INTO field_assertions(game_id,field_path,value,source_url,source_name,source_license,retrieved_at,confidence,status,candidate_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'accepted',$9) ON CONFLICT DO NOTHING",
      [
        gameId,
        evidence.field,
        JSON.stringify(evidence.value),
        evidence.url,
        new URL(evidence.url).hostname,
        evidence.license,
        evidence.collectedAt,
        evidence.confidence,
        candidateId,
      ],
    );

  for (const [index, media] of details.mediaCandidates.entries())
    await client.query(
      `INSERT INTO media_assets(game_id,role,source_url,preview_url,source_provider,official,independence_basis,rights_status,rights_url,license,attribution,width,height,spoiler,sort_order,state)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'candidate')
    ON CONFLICT(game_id,source_url) DO UPDATE SET role=EXCLUDED.role,preview_url=EXCLUDED.preview_url,source_provider=EXCLUDED.source_provider,official=EXCLUDED.official,independence_basis=EXCLUDED.independence_basis,rights_status=EXCLUDED.rights_status,rights_url=EXCLUDED.rights_url,license=EXCLUDED.license,attribution=EXCLUDED.attribution,width=EXCLUDED.width,height=EXCLUDED.height,spoiler=EXCLUDED.spoiler,sort_order=EXCLUDED.sort_order`,
      [
        gameId,
        media.role,
        media.sourceUrl,
        media.previewUrl,
        media.sourceProvider,
        media.official,
        media.independenceBasis,
        media.rightsStatus,
        media.rightsUrl,
        media.license,
        media.attribution,
        media.width,
        media.height,
        media.spoiler,
        index,
      ],
    );
  for (const video of details.videoCandidates)
    await client.query(
      `INSERT INTO video_embeds(game_id,provider,external_id,source_url,channel_name,channel_id,kind,official,embeddable,language,last_verified_at,state)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'candidate') ON CONFLICT(provider,external_id,game_id) DO UPDATE SET source_url=EXCLUDED.source_url,channel_name=EXCLUDED.channel_name,channel_id=EXCLUDED.channel_id,kind=EXCLUDED.kind,official=EXCLUDED.official,embeddable=EXCLUDED.embeddable,language=EXCLUDED.language,last_verified_at=EXCLUDED.last_verified_at`,
      [
        gameId,
        video.provider,
        video.externalId,
        video.sourceUrl,
        video.channelName,
        video.channelId,
        video.kind,
        video.official,
        video.embeddable,
        video.language,
        video.lastVerifiedAt,
      ],
    );
}
