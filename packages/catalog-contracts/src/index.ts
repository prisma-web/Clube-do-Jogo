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
  revision: number;
}
export interface CatalogCandidate {
  game: CatalogGame;
  evidence: Evidence[];
  model: string;
  promptVersion: string;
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
