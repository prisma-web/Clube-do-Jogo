import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import {
  ClubRpcError,
  fetchFavorites,
  fetchListDetail,
  fetchPublicProfile,
  previewInvite,
  readPublicClubCard,
  readShowcase,
} from "@clube-do-jogo/data";
import {
  automaticCover,
  coverAspect,
  coverFit,
  coverLights,
  coverPanels,
  coverStyle,
  isFavoriteHidden,
  profileCoverGames,
  profileDisplayName,
  usableImageUrl,
  type AvatarCrop,
  type CoverPanel,
  type CoverStyle,
  type ThemeId,
} from "@clube-do-jogo/domain";
import { isInviteToken } from "@clube-do-jogo/domain/invites";
import { catalog } from "@/lib/catalog";
import { publicClubGame, visitorCatalogGame } from "@/lib/catalog-game";
import { cfBackend } from "@/lib/cf-backend";
import { anonymousGate } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createVisitorClient } from "@/lib/supabase/server";
import { SHARE_FAN_MAX, SHARE_WALL_COVERS } from "./composition";
import { LANDING_CARD } from "./landing-card";
import { shareImagePath } from "./path";

const DESIGN = "1";
const FRESH = { game: 900, person: 60, club: cfBackend ? 3600 : 60, wall: 86_400 } as const;
const PROFILE_FAVORITES = 4;
const WALL_PAGE = 40;
const WALL_SPARE = 8;

export interface ShareCover {
  title: string;
  url: string | null;
}

export interface ShareGame {
  title: string;
  release_year: number | null;
  description: string | null;
  genres: string[];
  platforms: string[];
  cover: ShareCover;
  scenes: string[];
}

export interface ShareList {
  title: string;
  description: string | null;
  owner: string | null;
  count: number;
  covers: ShareCover[];
}

export interface ShareProfile {
  id: string;
  name: string;
  bio: string | null;
  avatar: { url: string; crop: AvatarCrop | null } | null;
  favorites: ShareCover[];
  panels: CoverPanel[];
  whole: CoverStyle["whole"];
  cuts: number[] | null;
  theme: ThemeId | null;
}

function fresh<T>(seconds: number, key: readonly string[], read: () => Promise<T>): Promise<T> {
  const period = Math.floor(Date.now() / 1000 / seconds);
  return unstable_cache(read, ["share-preview", ...key, String(period)], { revalidate: seconds })();
}

export function shareVersion(value: unknown): string {
  return DESIGN + createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
}

export const SITE_VERSION = shareVersion("site");
export const LANDING_VERSION = shareVersion(LANDING_CARD);
export const NEUTRAL_IMAGE = shareImagePath({ kind: "site", id: "inicio" }, SITE_VERSION);

const coverOf = (game: { title: string; image_url?: string | null }): ShareCover => ({ title: game.title, url: game.image_url?.trim() || null });

export function readShareGame(id: string): Promise<ShareGame | null> {
  return fresh(FRESH.game, ["game", id], async () => {
    const game = cfBackend ? await visitorCatalogGame(id) : await publicClubGame(createVisitorClient(), id);
    return (
      game && {
        title: game.title,
        release_year: game.release_year ?? null,
        description: game.description ?? null,
        genres: game.genres ?? [],
        platforms: game.platforms ?? [],
        cover: coverOf(game),
        scenes: (game.screenshot_urls ?? []).slice(0, 2),
      }
    );
  });
}

export function readShareList(id: string): Promise<ShareList | null> {
  return fresh(FRESH.person, ["list", id], async () => {
    const detail = await fetchListDetail(createVisitorClient(), id);
    return (
      detail && {
        title: detail.list.title,
        description: detail.list.description,
        owner: detail.owner?.name ?? null,
        count: detail.items.length,
        covers: detail.items.slice(0, SHARE_FAN_MAX).map(({ game }) => coverOf(game)),
      }
    );
  });
}

export function readShareProfile(id: string): Promise<ShareProfile | null> {
  return fresh(FRESH.person, ["profile", id], async () => {
    const db = createVisitorClient();
    const card = await fetchPublicProfile(db, id);
    if (!card?.can_view || card.profile_locked) return null;
    const [showcase, favorites] = await Promise.all([readShowcase(db, card), fetchFavorites(db, id)]);
    const visible = favorites.filter((entry) => !isFavoriteHidden(entry)).map(({ game }) => game);
    const games = profileCoverGames(showcase, [...favorites.map(({ game }) => game), ...showcase.games], automaticCover(favorites));
    const style = coverStyle(showcase);
    return {
      id: card.id,
      name: profileDisplayName(card.name),
      bio: card.bio,
      avatar: card.avatar_url ? { url: card.avatar_url, crop: card.avatar_crop ?? null } : null,
      favorites: visible.slice(0, PROFILE_FAVORITES).map(coverOf),
      panels: coverPanels(games, style, showcase.framing, coverLights(showcase.framing)),
      whole: style.whole,
      cuts: showcase.cuts,
      theme: showcase.themesEnabled ? showcase.theme : null,
    };
  });
}

async function clubCardDatabase(caller: Headers) {
  if (!cfBackend) return createVisitorClient();
  const gate = await anonymousGate(caller);
  if (gate !== "ok") throw new Error(`The visitor limit answered ${gate}`);
  const db = createAdminClient();
  if (!db) throw new Error("The server has no token for the Neon Data API");
  return db;
}

export async function readShareClub(slug: string) {
  const caller = await headers();
  return fresh(FRESH.club, ["club", slug], async () => readPublicClubCard(await clubCardDatabase(caller), slug, true));
}

export async function readShareInvite(token: string) {
  if (!isInviteToken(token)) return null;
  try {
    return await previewInvite(createVisitorClient(), token);
  } catch (error) {
    if (error instanceof ClubRpcError) return null;
    throw error;
  }
}

export function readWallCovers(): Promise<ShareCover[]> {
  return fresh(FRESH.wall, ["wall"], async () => {
    const pages = await Promise.all([0, WALL_PAGE].map((offset) => catalog.search("", { offset, limit: WALL_PAGE })));
    const covers = pages
      .flat()
      .map(coverOf)
      .filter(({ url }) => usableImageUrl(url) && coverFit(coverAspect(url)) !== "contain")
      .slice(0, SHARE_WALL_COVERS + WALL_SPARE);
    if (covers.length < SHARE_WALL_COVERS / 2) throw new Error("Poucas capas para a parede do Início");
    return covers;
  });
}
