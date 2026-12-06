export const approvedHosts = [
  "www.wikidata.org",
  "en.wikipedia.org",
  "pt.wikipedia.org",
  "commons.wikimedia.org",
  "api.openverse.org",
  "openverse.org",
  "www.youtube.com",
  "youtu.be",
];
export {
  discoverCommonsMedia,
  classifyCommonsImage,
  type CommonsImage,
} from "./commons.ts";
export const blockedCatalogHosts = [
  "api.igdb.com",
  "images.igdb.com",
  "www.igdb.com",
  "igdb.com",
  "api.rawg.io",
  "media.rawg.io",
  "rawg.io",
  "www.rawg.io",
] as const;
export const sourcePolicy = {
  structuredMetadata: {
    source: "Wikidata",
    license: "CC0",
    endpoint: "https://www.wikidata.org/w/api.php",
  },
  media:
    "No media publication without per-asset permission; Wikimedia membership alone does not establish a license.",
  prose:
    "Write original descriptions from cited facts; do not copy review text.",
  independence:
    "Do not query, cite, copy, compare against, or ingest IGDB/RAWG records or media. Provenance must establish an independent source even if the same official artwork exists elsewhere.",
};
export {
  buildDiscoveryRequests,
  discoverCatalogSources,
  type SourceFetchResult,
} from "./discovery.ts";
export {
  discoverSteamCover,
  type StorefrontCoverCandidate,
} from "./storefront.ts";
