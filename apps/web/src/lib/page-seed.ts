import { PHASE_PRODUCTION_BUILD } from "next/constants";
import type { ExploreHome, Game } from "@clube-do-jogo/domain";
import { readCatalogPage } from "./catalog-page";
import { cfBackend } from "./cf-backend";
import { readExploreHome } from "./explore-home";
import { createVisitorClient } from "./supabase/server";

const SEED_GAMES = 24;
const demo = !cfBackend && !process.env.NEXT_PUBLIC_SUPABASE_URL;

async function seedOf<T>(read: () => Promise<T | null>): Promise<T | null> {
  if (demo) return null;
  const seed = await read().catch((error: unknown) => {
    console.error("Página sem os jogos no HTML:", error);
    return null;
  });
  const keepsLastCopy = process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD;
  if (!seed && keepsLastCopy) throw new Error("O catálogo não respondeu: a página anterior continua no ar.");
  return seed;
}

export function publicHomeSeed(home: ExploreHome): ExploreHome | null {
  if (!home.recent.length || !home.upcoming.length) return null;
  const announced = home.announced.map((item) => ({ ...item, announcement: { ...item.announcement, announced_at: "" } }));
  return { ...home, announced, reviews: [], lists: [], people: [] };
}

export const readHomeSeed = () =>
  seedOf(async () => {
    const found = await readExploreHome(createVisitorClient(), false);
    return found && publicHomeSeed(found.home);
  });

export const readCatalogSeed = () =>
  seedOf<Game[]>(async () => {
    const { items } = await readCatalogPage("", { sort: "recent", offset: 0, limit: SEED_GAMES }, false);
    return items.length ? items : null;
  });
