import { linkCustomGameCover, noteImageBytes, readInlineCustomCovers } from "@clube-do-jogo/data";
import { CUSTOM_GAME_COVER_IMAGE } from "@clube-do-jogo/domain";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { serverMedia, storePicture } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const COVERS_PER_RUN = 50;

export async function POST(request: Request) {
  if (!(await cronAuthorized(request)))
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin || !serverMedia())
    return NextResponse.json({ error: "Envio de imagens indisponível." }, { status: 503 });
  let moved = 0;
  let skipped = 0;
  try {
    for (const { id, image_url } of await readInlineCustomCovers(admin, COVERS_PER_RUN)) {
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
