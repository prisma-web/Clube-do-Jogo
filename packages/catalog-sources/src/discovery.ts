export interface SourceFetchResult {
  host: string;
  url: string;
  status: "succeeded" | "failed" | "rate_limited" | "blocked";
  httpStatus: number | null;
  error: string | null;
  entries: unknown[];
}

const endpoints = [
  {
    host: "www.wikidata.org",
    build(title: string) {
      const query = new URLSearchParams({
        action: "wbsearchentities",
        search: title,
        language: "en",
        uselang: "en",
        type: "item",
        limit: "8",
        format: "json",
      });
      return `https://www.wikidata.org/w/api.php?${query}`;
    },
    select(value: any) {
      return (value.search || []).map((item: any) => ({
        id: String(item.id || "").slice(0, 30),
        label: String(item.label || "").slice(0, 300),
        description: String(item.description || "").slice(0, 500),
        url: String(item.concepturi || "").slice(0, 1000),
      }));
    },
  },
  ...["en.wikipedia.org", "pt.wikipedia.org"].map((host) => ({
    host,
    build(title: string) {
      const query = new URLSearchParams({
        action: "query",
        list: "search",
        srsearch: `${title} video game`,
        srlimit: "6",
        format: "json",
        formatversion: "2",
      });
      return `https://${host}/w/api.php?${query}`;
    },
    select(value: any) {
      return (value.query?.search || []).map((item: any) => ({
        pageid: Number(item.pageid),
        title: String(item.title || "").slice(0, 300),
        snippet: String(item.snippet || "")
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 500),
        url: `https://${host}/?curid=${Number(item.pageid)}`,
      }));
    },
  })),
  {
    host: "commons.wikimedia.org",
    build(title: string) {
      const query = new URLSearchParams({
        action: "query",
        generator: "search",
        gsrsearch: `${title} video game`,
        gsrnamespace: "6",
        gsrlimit: "8",
        prop: "imageinfo",
        iiprop: "size|extmetadata",
        format: "json",
        formatversion: "2",
      });
      return `https://commons.wikimedia.org/w/api.php?${query}`;
    },
    select(value: any) {
      return (value.query?.pages || []).map((item: any) => {
        const metadata = item.imageinfo?.[0]?.extmetadata || {};
        return {
          pageid: Number(item.pageid),
          title: String(item.title || "").slice(0, 300),
          width: Number(item.imageinfo?.[0]?.width) || null,
          height: Number(item.imageinfo?.[0]?.height) || null,
          license: String(metadata.LicenseShortName?.value || "").slice(0, 100),
          artist: String(metadata.Artist?.value || "")
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 500),
          pageUrl: `https://commons.wikimedia.org/?curid=${Number(item.pageid)}`,
        };
      });
    },
  },
  {
    host: "api.openverse.org",
    build(title: string) {
      const query = new URLSearchParams({
        q: `${title} video game`,
        page_size: "8",
        mature: "false",
        license_type: "commercial",
      });
      return `https://api.openverse.org/v1/images/?${query}`;
    },
    select(value: any) {
      return (value.results || []).map((item: any) => ({
        id: String(item.id || "").slice(0, 100),
        title: String(item.title || "").slice(0, 300),
        creator: String(item.creator || "").slice(0, 300),
        provider: String(item.provider || "").slice(0, 100),
        source: String(item.source || "").slice(0, 100),
        license: String(item.license || "").slice(0, 100),
        licenseVersion: String(item.license_version || "").slice(0, 30),
        licenseUrl: String(item.license_url || "").slice(0, 1000),
        sourceUrl: String(item.foreign_landing_url || "").slice(0, 2000),
        previewUrl: String(item.thumbnail || item.url || "").slice(0, 2000),
        width: Number(item.width) || null,
        height: Number(item.height) || null,
      }));
    },
  },
] as const;

export function buildDiscoveryRequests(title: string) {
  if (!title.trim() || title.length > 300) throw new Error("invalid_title");
  return endpoints.map((endpoint) => ({
    host: endpoint.host,
    url: endpoint.build(title.trim()),
  }));
}

export async function discoverCatalogSources(
  title: string,
  allowedHosts: string[],
): Promise<SourceFetchResult[]> {
  const requests = buildDiscoveryRequests(title);
  return Promise.all(
    requests.map(async (request, index): Promise<SourceFetchResult> => {
      if (!allowedHosts.includes(request.host))
        return {
          ...request,
          status: "blocked",
          httpStatus: null,
          error: "source_policy_blocked",
          entries: [],
        };
      try {
        const response = await fetch(request.url, {
          signal: AbortSignal.timeout(
            request.host === "api.openverse.org" ? 10_000 : 15_000,
          ),
          headers: {
            accept: "application/json",
            "user-agent": "ClubeDoJogoCatalog/0.1 (local editorial pilot)",
          },
        });
        if (response.status === 429)
          return {
            ...request,
            status: "rate_limited",
            httpStatus: 429,
            error: "rate_limited",
            entries: [],
          };
        if (!response.ok)
          return {
            ...request,
            status: "failed",
            httpStatus: response.status,
            error: `http_${response.status}`,
            entries: [],
          };
        const raw = await response.text();
        if (raw.length > 1_000_000) throw new Error("response_too_large");
        return {
          ...request,
          status: "succeeded",
          httpStatus: response.status,
          error: null,
          entries: endpoints[index].select(JSON.parse(raw)).slice(0, 8),
        };
      } catch (error) {
        return {
          ...request,
          status: "failed",
          httpStatus: null,
          error:
            error instanceof Error ? error.message.slice(0, 500) : "unknown",
          entries: [],
        };
      }
    }),
  );
}
