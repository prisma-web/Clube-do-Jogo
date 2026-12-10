import { readTrendingSignals, saveTrendingGames } from "@clube-do-jogo/data";
import { rankTrending } from "@clube-do-jogo/domain";
import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!(await cronAuthorized(request)))
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin)
    return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  try {
    const saved = await saveTrendingGames(admin, rankTrending(await readTrendingSignals(admin)));
    return NextResponse.json({ saved });
  } catch (error) {
    console.error("Em alta não atualizado:", error);
    return NextResponse.json({ error: "Não foi possível atualizar o Em alta." }, { status: 500 });
  }
}
