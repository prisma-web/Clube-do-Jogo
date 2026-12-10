import { readTrendingSignals, saveTrendingGames } from "@clube-do-jogo/data";
import { dayKey, rankTrending } from "@clube-do-jogo/domain";
import { NextResponse } from "next/server";
import { readCatalogPage } from "@/lib/catalog-page";
import { cronAuthorized } from "@/lib/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 120;

const RELEASES = 40;

function withoutReleases(error: unknown) {
  console.error("Em alta sem lançamentos do catálogo:", error);
  return [];
}

export async function POST(request: Request) {
  if (!(await cronAuthorized(request)))
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin)
    return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  try {
    const [signals, releases] = await Promise.all([
      readTrendingSignals(admin),
      readCatalogPage("", { sort: "recent", limit: RELEASES }, true).then((page) => page.items, withoutReleases),
    ]);
    const saved = await saveTrendingGames(admin, rankTrending(signals, releases, dayKey(new Date())));
    return NextResponse.json({ saved });
  } catch (error) {
    console.error("Em alta não atualizado:", error);
    return NextResponse.json({ error: "Não foi possível atualizar o Em alta." }, { status: 500 });
  }
}
