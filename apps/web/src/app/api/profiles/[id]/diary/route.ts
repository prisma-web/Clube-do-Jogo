import { fetchPublicDiaryPage } from "@clube-do-jogo/data";
import { identityRoute } from "@/lib/api-route";
import { answerPublicPage, PROFILE_NOT_FOUND } from "@/lib/visitor-page";

const LAST_OFFSET = 10_000;

export const GET = identityRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const offset = Number(new URL(request.url).searchParams.get("offset") ?? 0);
  if (!Number.isInteger(offset) || offset < 0 || offset > LAST_OFFSET) return Response.json({ error: "Página inválida." }, { status: 400 });
  return answerPublicPage(id, PROFILE_NOT_FOUND, (db) => fetchPublicDiaryPage(db, id, offset));
});
