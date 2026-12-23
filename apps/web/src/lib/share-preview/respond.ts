import "server-only";
import { anonymousGate } from "@/lib/rate-limit";
import { getServerSiteUrl } from "@/lib/site-url";
import { parseShareImage, shareImagePath, type ShareTarget } from "./path";
import {
  LANDING_VERSION,
  NEUTRAL_IMAGE,
  readShareClub,
  readShareGame,
  readShareList,
  readShareProfile,
  readWallCovers,
  shareVersion,
  SITE_VERSION,
} from "./read";
import { renderClub, renderGame, renderLanding, renderList, renderProfile, renderWall } from "./render";

const CATALOG = "public, max-age=86400, s-maxage=2592000";
const LIVE = "private, no-store";
const CLUB = "public, max-age=300, s-maxage=300";
const NEUTRAL = "public, max-age=60, s-maxage=60";

interface ShareImage {
  version: string;
  cache: string;
  render: () => Promise<Buffer>;
}

async function shareImage({ kind, id }: ShareTarget): Promise<ShareImage | null> {
  if (kind === "site" && id === "landing") return { version: LANDING_VERSION, cache: CATALOG, render: renderLanding };
  if (kind === "site")
    return { version: SITE_VERSION, cache: CATALOG, render: async () => renderWall(id === "buscar" ? "buscar" : "inicio", await readWallCovers()) };
  if (kind === "jogo") {
    const game = await readShareGame(id);
    return game && { version: shareVersion(game), cache: CATALOG, render: () => renderGame(game) };
  }
  if (kind === "lista") {
    const list = await readShareList(id);
    return list && { version: shareVersion(list), cache: LIVE, render: () => renderList(list) };
  }
  if (kind === "perfil") {
    const profile = await readShareProfile(id);
    return profile && { version: shareVersion(profile), cache: LIVE, render: () => renderProfile(profile) };
  }
  const club = await readShareClub(id);
  return (
    club && {
      version: shareVersion(club),
      cache: CLUB,
      render: () => renderClub(club),
    }
  );
}

const moved = (path: string, cache: string) =>
  new Response(null, { status: 307, headers: { Location: `${getServerSiteUrl()}${path}`, "Cache-Control": cache } });

export async function shareImageResponse(request: Request, parts: readonly string[]): Promise<Response> {
  const asked = parseShareImage(parts);
  if (!asked) return new Response(null, { status: 404, headers: { "Cache-Control": NEUTRAL } });
  if ((await anonymousGate(request.headers)) === "limited")
    return new Response(null, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  try {
    const image = await shareImage(asked);
    if (!image) return moved(NEUTRAL_IMAGE, NEUTRAL);
    const path = shareImagePath(asked, image.version);
    const { pathname, search } = new URL(request.url);
    if (pathname + search !== path) return moved(path, "no-store");
    const bytes = await image.render();
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(bytes.byteLength), "Cache-Control": image.cache },
    });
  } catch (error) {
    console.error("Prévia de link sem imagem:", error);
    if (asked.kind === "site") return new Response(null, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
    return moved(NEUTRAL_IMAGE, "no-store");
  }
}
