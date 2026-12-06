import type {
  CatalogCandidate,
  JobState,
} from "../../catalog-contracts/src/index.ts";
import { uuidPattern } from "../../catalog-contracts/src/index.ts";
import { blockedCatalogHosts } from "../../catalog-sources/src/index.ts";

export function normalizeTitle(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function priority(
  input: {
    demand: number;
    popularity: number;
    releaseAt?: number;
    incomplete: number;
    manual: number;
  },
  now = Date.now(),
) {
  const recent = input.releaseAt
    ? Math.max(0, 1 - Math.abs(now - input.releaseAt) / (365 * 86400000))
    : 0;
  return (
    Math.log1p(Math.max(0, input.demand)) * 20 +
    Math.max(0, Math.min(100, input.popularity)) / 5 +
    recent * 10 +
    input.incomplete * 5 +
    input.manual
  );
}
const transitions: Record<JobState, JobState[]> = {
  queued: ["researching"],
  researching: ["candidate_ready", "retryable_failure", "manual_review"],
  candidate_ready: ["reviewing"],
  reviewing: ["published", "manual_review", "rejected", "retryable_failure"],
  manual_review: ["published", "rejected", "queued"],
  published: ["queued"],
  retryable_failure: ["queued", "researching", "rejected"],
  rejected: ["queued"],
};
export function canTransition(from: JobState, to: JobState) {
  return transitions[from].includes(to);
}
export function isApprovedReview(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const review = value as {
    approved?: unknown;
    issues?: unknown;
    checkedUrls?: unknown;
  };
  return (
    review.approved === true &&
    Array.isArray(review.issues) &&
    review.issues.length === 0 &&
    Array.isArray(review.checkedUrls) &&
    review.checkedUrls.length > 0 &&
    review.checkedUrls.length <= 100 &&
    review.checkedUrls.every((item) => {
      try {
        const url = new URL(item);
        return (
          typeof item === "string" &&
          url.protocol === "https:" &&
          !url.username &&
          !url.password
        );
      } catch {
        return false;
      }
    })
  );
}
export function validateCandidate(
  candidate: CatalogCandidate,
  allowedHosts: string[],
  now = Date.now(),
): string[] {
  const errors: string[] = [];
  const game = candidate?.game;
  if (!game || !uuidPattern.test(game.id) || !game.title?.trim())
    return ["invalid_identity"];
  if (
    typeof game.description !== "string" ||
    game.description.length > 10000 ||
    game.title.length > 300 ||
    !Number.isInteger(game.revision) ||
    game.revision < 1
  )
    errors.push("invalid_record");
  if (
    ![game.aliases, game.genres, game.platforms, game.screenshot_urls].every(
      (values) =>
        Array.isArray(values) &&
        values.length <= 100 &&
        values.every((v) => typeof v === "string" && v.length <= 2000),
    )
  )
    return [...errors, "invalid_arrays"];
  if (
    game.release_year !== null &&
    (!Number.isInteger(game.release_year) ||
      game.release_year < 1950 ||
      game.release_year > new Date(now).getUTCFullYear() + 15)
  )
    errors.push("invalid_release_year");
  if (!candidate.model || !candidate.promptVersion)
    errors.push("missing_executor_version");
  if (!Array.isArray(candidate.evidence) || !candidate.evidence.length)
    return [...errors, "missing_evidence"];
  for (const field of [
    "title",
    "aliases",
    "description",
    "release_year",
    "genres",
    "platforms",
    "average_rating",
    "duration_hours",
  ] as const) {
    const value = game[field];
    if (
      value !== null &&
      value !== "" &&
      (!Array.isArray(value) || value.length) &&
      !candidate.evidence.some(
        (e) =>
          e.field === field &&
          e.confidence >= 0.85 &&
          JSON.stringify(e.value) === JSON.stringify(value),
      )
    )
      errors.push(`unsupported:${field}`);
  }
  for (const evidence of candidate.evidence) {
    try {
      const url = new URL(evidence.url);
      if (
        url.protocol !== "https:" ||
        !allowedHosts.includes(url.hostname) ||
        url.username ||
        url.password
      )
        errors.push("unapproved_source");
    } catch {
      errors.push("invalid_url");
    }
    if (!evidence.license?.trim()) errors.push("missing_rights");
    const date = Date.parse(evidence.collectedAt);
    if (!Number.isFinite(date) || date > now + 60000)
      errors.push("invalid_evidence_date");
    if (
      !Number.isFinite(evidence.confidence) ||
      evidence.confidence < 0 ||
      evidence.confidence > 1
    )
      errors.push("invalid_confidence");
  }
  for (const url of [
    game.image_url,
    ...game.screenshot_urls,
    game.trailer_url,
  ].filter(Boolean)) {
    try {
      const parsed = new URL(url!);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password)
        errors.push("invalid_media_url");
    } catch {
      errors.push("invalid_media_url");
    }
    if (
      !candidate.evidence.some(
        (e) =>
          e.value === url &&
          ["CC0", "CC-BY-4.0", "publisher-permission"].includes(e.license),
      )
    )
      errors.push("unlicensed_media");
  }
  if (
    game.average_rating !== null &&
    (!Number.isFinite(game.average_rating) ||
      game.average_rating < 0 ||
      game.average_rating > 100)
  )
    errors.push("invalid_rating");
  if (
    game.duration_hours !== null &&
    (!Number.isFinite(game.duration_hours) || game.duration_hours < 0)
  )
    errors.push("invalid_duration");
  const details = game.details;
  if (details) {
    if (details.schemaVersion !== 4) errors.push("invalid_rich_schema");
    const boundedArrays = [
      details.names,
      details.releases,
      details.companies,
      details.relations,
      details.themes,
      details.gameModes,
      details.perspectives,
      details.playerModes,
      details.ageRatings,
      details.officialWebsites,
      details.stores,
      details.originalLanguages,
      details.supportedLanguages,
      details.accessibility,
      details.crossplay,
      details.crossSave,
      details.systemRequirements,
      details.durationEstimates,
      details.mediaCandidates,
      details.videoCandidates,
    ];
    if (
      boundedArrays.some((value) => !Array.isArray(value) || value.length > 200)
    )
      errors.push("invalid_rich_arrays");
    for (const media of details.mediaCandidates || []) {
      try {
        const source = new URL(media.sourceUrl);
        if (
          source.protocol !== "https:" ||
          blockedCatalogHosts.some(
            (host) =>
              source.hostname === host || source.hostname.endsWith(`.${host}`),
          )
        )
          errors.push("non_independent_media_source");
      } catch {
        errors.push("invalid_media_candidate_url");
      }
      if (media.previewUrl) {
        try {
          const preview = new URL(media.previewUrl);
          if (
            preview.protocol !== "https:" ||
            preview.username ||
            preview.password ||
            blockedCatalogHosts.some(
              (host) =>
                preview.hostname === host ||
                preview.hostname.endsWith(`.${host}`),
            )
          )
            errors.push("invalid_media_preview_url");
        } catch {
          errors.push("invalid_media_preview_url");
        }
      }
      if (!media.independenceBasis?.trim())
        errors.push("missing_independence_basis");
      if (/\b(?:igdb|rawg)\b/i.test(media.sourceProvider))
        errors.push("non_independent_media_source");
      if (
        media.rightsStatus === "allowed" &&
        (!media.rightsUrl || !media.license)
      )
        errors.push("incomplete_media_rights");
    }
    for (const duration of details.durationEstimates || []) {
      if (
        !Number.isFinite(duration.hours) ||
        duration.hours < 0 ||
        duration.confidence < 0 ||
        duration.confidence > 1 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(duration.asOf)
      )
        errors.push("invalid_duration_estimate");
    }
    for (const video of details.videoCandidates || []) {
      try {
        const source = new URL(video.sourceUrl);
        if (
          source.protocol !== "https:" ||
          source.username ||
          source.password ||
          blockedCatalogHosts.some(
            (host) =>
              source.hostname === host || source.hostname.endsWith(`.${host}`),
          )
        )
          errors.push("invalid_video_candidate_url");
      } catch {
        errors.push("invalid_video_candidate_url");
      }
    }
  }
  return [...new Set(errors)];
}
