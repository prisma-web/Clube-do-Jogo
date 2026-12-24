import "server-only";
import { resolveLinkInDatabase, type DatabasePort, type LinkResolution } from "@clube-do-jogo/data";
import { linkPath, linkSuffix, parseLinkSegment, type LinkKind, type LinkSegment } from "@clube-do-jogo/domain";
import { catalogGameLink } from "./catalog";

const LINK_PAGE = /^\/(jogos|perfil|listas)\/([^/]+)/;
const KINDS: Record<string, LinkKind> = { jogos: "jogo", perfil: "perfil", listas: "lista" };

async function resolve(kind: LinkKind, segment: LinkSegment, club: DatabasePort | null): Promise<LinkResolution | null> {
  if (kind !== "jogo") return club && resolveLinkInDatabase(club, kind, segment);
  const custom = "slug" in segment && segment.slug.includes("--");
  if (!custom) {
    const catalog = await catalogGameLink(segment);
    if (catalog?.slug) return catalog;
  }
  return club && resolveLinkInDatabase(club, kind, segment);
}

export async function canonicalLinkRedirect(url: URL, headers: Headers, club: DatabasePort | null): Promise<URL | null> {
  const match = LINK_PAGE.exec(url.pathname);
  const destination = headers.get("sec-fetch-dest");
  if (!match || headers.has("rsc") || (destination !== null && destination !== "document")) return null;
  const kind = KINDS[match[1]];
  const segment = parseLinkSegment(match[2]);
  if (!segment || ("slug" in segment && segment.slug === match[2])) return null;
  try {
    const found = await resolve(kind, segment, club);
    if (!found?.slug || match[2] === found.slug) return null;
    return new URL(`${linkPath(kind, found, linkSuffix(kind, url.pathname) ?? "")}${url.search}`, url.origin);
  } catch (error) {
    console.warn("Link sem redirecionamento:", kind, error instanceof Error ? error.message : error);
    return null;
  }
}
