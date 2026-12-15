import { identityRoute } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";
import { AVATAR_IMAGE, imageBytesProblem, mediaImageLabels } from "@clube-do-jogo/domain";
import { readBodyCapped, serverMedia, storePicture } from "@/lib/media";

export const runtime = "nodejs";

export const POST = identityRoute(async function POST(request: Request) {
  if (!serverMedia()) return new Response(null, { status: 404 });
  const db = await createClient();
  const userId = await requestUserId(db);
  if (!userId) return Response.json({ error: "Não autorizado." }, { status: 401 });
  const bytes = await readBodyCapped(request, AVATAR_IMAGE.maxBytes);
  if (!bytes)
    return Response.json({ error: imageBytesProblem(AVATAR_IMAGE) }, { status: 413 });
  try {
    const stored = await storePicture("avatars", userId, bytes, AVATAR_IMAGE);
    if ("problem" in stored) return Response.json({ error: stored.problem }, { status: 400 });
    return Response.json({ url: stored.url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Avatar upload failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: mediaImageLabels.uploadFailed }, { status: 502 });
  }
});
