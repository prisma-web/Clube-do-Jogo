import { linkCustomGameCover, noteImageBytes, readInlineCustomCovers, type InlineCustomCover } from "@clube-do-jogo/data";
import { CUSTOM_GAME_COVER_IMAGE } from "@clube-do-jogo/domain";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { serverMedia, storePicture } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const PAGE = 20;
const MOVES_PER_RUN = 50;
const BUDGET_MS = 40_000;
const FIRST_ID = "00000000-0000-0000-0000-000000000000";

export async function POST(request: Request) {
  if (!(await cronAuthorized(request)))
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin || !serverMedia())
    return NextResponse.json({ error: "Envio de imagens indisponível." }, { status: 503 });
  const deadline = Date.now() + BUDGET_MS;
  let moved = 0;
  let skipped = 0;
  let covers: InlineCustomCover[] = [];
  let last = FIRST_ID;
  const next = async () => {
    if (moved >= MOVES_PER_RUN || Date.now() >= deadline) return;
    if (!covers.length) covers = await readInlineCustomCovers(admin, last, PAGE);
    return covers.shift();
  };
  try {
    for (let cover = await next(); cover; cover = await next()) {
      const { id, image_url } = cover;
      last = id;
      const image = noteImageBytes(image_url);
      const stored = image && (await storePicture("games", id, image.bytes, CUSTOM_GAME_COVER_IMAGE));
      const linked =
        stored && "url" in stored &&
        (await linkCustomGameCover(admin, id, createHash("md5").update(image_url).digest("hex"), stored.url));
      if (linked) moved++;
      else skipped++;
    }
    return NextResponse.json({ moved, skipped });
  } catch (error) {
    console.error("Custom covers not moved:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Não foi possível mover as capas.", moved, skipped }, { status: 500 });
  }
}
