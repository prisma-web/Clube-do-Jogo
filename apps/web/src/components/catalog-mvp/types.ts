import type { CatalogGame } from "@clube/catalog-contracts";

export type LocalGame = CatalogGame & {
  provenance: {
    wikidata?: string;
    cover?: {
      source: string;
      url: string;
      kind: string;
      width: number;
      height: number;
      review: string;
    };
    synopsis?: { source: string; method: string };
    metadataCheckedAt?: string;
  };
  releases?: {
    display: string;
    event: string;
    platform: string;
    region: string;
  }[];
  readiness: "ready" | "review" | "collected";
  issues: string[];
};
export type CollectionStats = {
  total: number;
  ready: number;
  review: number;
  collected: number;
  requests: number;
  bytes: number;
  updatedAt: string;
};
export type LibraryStatus = "want" | "playing" | "finished";
export type PersonalLibrary = Record<string, LibraryStatus>;
export const statusLabels: Record<LibraryStatus, string> = {
  want: "Quero jogar",
  playing: "Jogando",
  finished: "Concluído",
};
export const normalizeSearch = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");

export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const id =
      host === "youtu.be"
        ? parsed.pathname.slice(1)
        : ["youtube.com", "youtube-nocookie.com"].includes(host)
          ? parsed.searchParams.get("v") ||
            parsed.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1]
          : null;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function safeSource(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
