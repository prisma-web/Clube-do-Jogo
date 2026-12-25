import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { permanentRedirect } from "next/navigation";
import { resolveLinkInDatabase, type LinkResolution } from "@clube-do-jogo/data";
import { linkPath, linkSuffix, parseLinkSegment, type LinkKind, type LinkSegment } from "@clube-do-jogo/domain";
import { catalogGameLink } from "./catalog";
import { LINK_PATH_HEADER } from "./link-path";
import { visitorOnCloudflare } from "./request-user";
import { createClient } from "./supabase/server";
import { withVisitorDatabase } from "./visitor-database";

export const LINK_KINDS: readonly LinkKind[] = ["jogo", "perfil", "lista"];
export const isLinkKind = (value: string): value is LinkKind => LINK_KINDS.some((kind) => kind === value);

async function inClubDatabase(kind: LinkKind, segment: LinkSegment): Promise<LinkResolution | null> {
  if (await visitorOnCloudflare()) {
    if (kind === "jogo") return null;
    return withVisitorDatabase((open) => resolveLinkInDatabase(open(), kind, segment));
  }
  return resolveLinkInDatabase(await createClient(), kind, segment);
}

async function resolveGame(segment: LinkSegment): Promise<LinkResolution | null> {
  const club = await inClubDatabase("jogo", segment);
  if (club?.slug) return club;
  return (await catalogGameLink(segment)) ?? club;
}

export async function resolveLinkStrictly(kind: LinkKind, raw: string): Promise<LinkResolution | null> {
  const segment = parseLinkSegment(raw);
  if (!segment) return null;
  return kind === "jogo" ? resolveGame(segment) : inClubDatabase(kind, segment);
}

export const resolveLink = cache(async (kind: LinkKind, raw: string): Promise<LinkResolution | null> => {
  try {
    return await resolveLinkStrictly(kind, raw);
  } catch (error) {
    console.warn("Link sem resolução:", kind, error instanceof Error ? error.message : error);
    const segment = parseLinkSegment(raw);
    return segment && "id" in segment ? { id: segment.id, slug: null } : null;
  }
});

export async function opensDocument() {
  const destination = (await headers()).get("sec-fetch-dest");
  return destination === null || destination === "document";
}

export async function canonicalLinkPage(kind: LinkKind, raw: string): Promise<LinkResolution | null> {
  if (!(await opensDocument())) return null;
  const found = await resolveLink(kind, raw);
  if (!found?.slug || raw === found.slug) return found;
  const requested = new URL((await headers()).get(LINK_PATH_HEADER) ?? "/", "http://link.invalid");
  permanentRedirect(`${linkPath(kind, found, linkSuffix(kind, requested.pathname) ?? "")}${requested.search}`);
}
