export interface StorefrontCoverCandidate {
  title: string;
  sourceUrl: string;
  originalUrl: string;
  previewUrl: string;
  width: number;
  height: number;
  sha1: string;
  artist: string;
  license: string;
  licenseUrl: string;
  restrictions: string;
  description: string;
  role: "cover_candidate";
  rights: "unresolved";
  publication: "not_published";
  provider: "steam";
  externalId: string;
}

/** Discovers a standardized storefront cover from a Wikidata-verified Steam app ID. */
export async function discoverSteamCover(
  identity: { id: string; title: string },
  fetcher: typeof fetch = fetch,
): Promise<StorefrontCoverCandidate | null> {
  if (!/^Q\d+$/.test(identity.id)) throw new Error("invalid_identity");
  const entityResponse = await fetcher(
    `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: identity.id, props: "claims", format: "json", formatversion: "2" })}`,
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!entityResponse.ok)
    throw new Error(`Wikidata HTTP ${entityResponse.status}`);
  const entity = await entityResponse.json();
  const appId = entity.entities?.[identity.id]?.claims?.P1733?.find(
    (claim: any) => claim.rank !== "deprecated",
  )?.mainsnak?.datavalue?.value;
  if (typeof appId !== "string" || !/^\d{1,12}$/.test(appId)) return null;

  const previewUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900_2x.jpg`;
  const imageResponse = await fetcher(previewUrl, {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (
    !imageResponse.ok ||
    !/^image\/(jpeg|webp)$/.test(
      imageResponse.headers.get("content-type") || "",
    )
  )
    return null;
  return {
    title: `${identity.title} — Steam library cover`,
    sourceUrl: `https://store.steampowered.com/app/${appId}/`,
    originalUrl: previewUrl,
    previewUrl,
    width: 1200,
    height: 1800,
    sha1: "",
    artist: "",
    license: "Rights not clarified",
    licenseUrl: "",
    restrictions:
      "Store asset; requires source-policy review before publication",
    description: `Standardized store cover resolved from Wikidata P1733 (${appId})`,
    role: "cover_candidate",
    rights: "unresolved",
    publication: "not_published",
    provider: "steam",
    externalId: appId,
  };
}
