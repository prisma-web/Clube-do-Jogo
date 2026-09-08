export type JobState =
  | "queued"
  | "researching"
  | "candidate_ready"
  | "reviewing"
  | "manual_review"
  | "published"
  | "retryable_failure"
  | "rejected";
export interface Evidence {
  field: string;
  url: string;
  /** UTC ingestion timestamp recorded by the worker, not a model-supplied source date. */
  collectedAt: string;
  license: string;
  confidence: number;
  value: unknown;
}
export interface CatalogGame {
  id: string;
  title: string;
  aliases: string[];
  description: string;
  /** First full release of this edition; excludes early access and later ports. */
  release_year: number | null;
  duration_hours: number | null;
  average_rating: number | null;
  genres: string[];
  platforms: string[];
  image_url: string | null;
  screenshot_urls: string[];
  trailer_url: string | null;
  /** Durable editorial data. Acquisition candidates and rights review remain internal. */
  details?: RichCatalogDetails;
  revision: number;
}
export type ReleasePrecision = "day" | "month" | "year" | "unknown";
export interface GameRelease {
  date: string | null;
  precision: ReleasePrecision;
  platform: string | null;
  region: string | null;
  kind: "early_access" | "full" | "port" | "rerelease" | "unknown";
  status: "announced" | "released" | "cancelled" | "unknown";
}
export interface GameCompany {
  name: string;
  role: "developer" | "publisher" | "porting" | "support";
}
export interface GameRelation {
  relation:
    | "dlc"
    | "expansion"
    | "remake_of"
    | "remaster_of"
    | "edition_of"
    | "bundle_of"
    | "sequel_to"
    | "prequel_to"
    | "collection_member";
  title: string;
  externalRef: string;
}
export interface DurationEstimate {
  category: "hasty" | "normal" | "completionist";
  hours: number;
  lowHours: number | null;
  highHours: number | null;
  sampleSize: number | null;
  platform: string | null;
  edition: string | null;
  asOf: string;
  sourceUrl: string;
  confidence: number;
}
export interface MediaCandidate {
  role:
    | "cover"
    | "gameplay"
    | "cutscene"
    | "interface"
    | "concept_art"
    | "key_art"
    | "fallback";
  sourceUrl: string;
  /** Direct remote image used only by the quarantined editorial preview. */
  previewUrl: string | null;
  sourceProvider: string;
  official: boolean;
  independenceBasis: string;
  rightsStatus: "unreviewed" | "allowed" | "denied" | "needs_permission";
  rightsUrl: string | null;
  license: string | null;
  attribution: string | null;
  width: number | null;
  height: number | null;
  spoiler: boolean;
}
export interface VideoCandidate {
  provider: "youtube" | "vimeo" | "other";
  externalId: string;
  sourceUrl: string;
  channelName: string | null;
  channelId: string | null;
  kind:
    | "official_trailer"
    | "launch_trailer"
    | "official_gameplay"
    | "representative";
  official: boolean;
  embeddable: boolean;
  language: string | null;
  lastVerifiedAt: string | null;
}
export interface LocalizedName {
  name: string;
  locale: string | null;
  kind: "canonical" | "localized" | "alias";
  preferred: boolean;
}
export interface RichCatalogDetails {
  schemaVersion: 4;
  gameType:
    | "main_game"
    | "dlc"
    | "expansion"
    | "remake"
    | "remaster"
    | "edition"
    | "bundle"
    | "unknown";
  names: LocalizedName[];
  releases: GameRelease[];
  companies: GameCompany[];
  relations: GameRelation[];
  themes: string[];
  gameModes: string[];
  perspectives: string[];
  playerModes: string[];
  ageRatings: string[];
  officialWebsites: string[];
  stores: string[];
  originalLanguages: string[];
  supportedLanguages: string[];
  accessibility: string[];
  crossplay: string[];
  crossSave: string[];
  systemRequirements: string[];
  durationEstimates: DurationEstimate[];
  mediaCandidates: MediaCandidate[];
  videoCandidates: VideoCandidate[];
}
export interface CatalogCandidate {
  game: CatalogGame;
  evidence: Evidence[];
  model: string;
  promptVersion: string;
  executor?: {
    provider: "codex_cli";
    model: string;
    reasoningEffort: string;
    cliVersion: string;
  };
}
export interface CatalogClient {
  search(
    query: string,
    options?: {
      offset?: number;
      limit?: number;
      sort?: string;
      genre?: string;
      platform?: string;
      year?: number;
    },
  ): Promise<CatalogGame[]>;
  get(id: string): Promise<CatalogGame | null>;
  request(id: string): Promise<"queued" | "published" | "not_allowed">;
}
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
