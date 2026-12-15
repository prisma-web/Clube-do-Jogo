import { identityRoute } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";
import { imageBytesProblem, mediaImageLabels, NOTE_IMAGE, NOTE_IMAGE_MAX_GIF_BYTES } from "@clube-do-jogo/domain";
import { readBodyCapped, serverPrivateMedia, signNoteImageUrls, storeNoteImage } from "@/lib/media";

export const runtime = "nodejs";

const PRIVATE = { "Cache-Control": "private, no-store" };

export const POST = identityRoute(async function POST(request: Request) {
  if (!serverPrivateMedia()) return new Response(null, { status: 404, headers: PRIVATE });
  const db = await createClient();
  const userId = await requestUserId(db);
  if (!userId) return Response.json({ error: "Não autorizado." }, { status: 401 });
  const bytes = await readBodyCapped(request, Math.max(NOTE_IMAGE.maxBytes, NOTE_IMAGE_MAX_GIF_BYTES));
  if (!bytes) return Response.json({ error: imageBytesProblem(NOTE_IMAGE) }, { status: 413 });
  try {
    const stored = await storeNoteImage(userId, bytes);
    if ("problem" in stored) return Response.json({ error: stored.problem }, { status: 400 });
    const { urls } = await signNoteImageUrls([stored.key]);
    return Response.json({ key: stored.key, url: urls[stored.key] }, { headers: PRIVATE });
  } catch (error) {
    console.error("Note image upload failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: mediaImageLabels.uploadFailed }, { status: 502 });
  }
});
