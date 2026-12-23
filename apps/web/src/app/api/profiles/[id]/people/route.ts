import { fetchPublicFollowPeople } from "@clube-do-jogo/data";
import { identityRoute } from "@/lib/api-route";
import { answerPublicPage, PROFILE_NOT_FOUND } from "@/lib/visitor-page";

export const GET = identityRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const direction = new URL(request.url).searchParams.get("direction");
  if (direction !== "followers" && direction !== "following") return Response.json({ error: "Lista inválida." }, { status: 400 });
  return answerPublicPage(id, PROFILE_NOT_FOUND, (db) => fetchPublicFollowPeople(db, id, direction));
});
