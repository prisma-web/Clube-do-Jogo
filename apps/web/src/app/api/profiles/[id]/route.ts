import { fetchPublicProfilePage } from "@clube-do-jogo/data";
import { identityRoute } from "@/lib/api-route";
import { answerPublicPage, PROFILE_NOT_FOUND } from "@/lib/visitor-page";

export const GET = identityRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return answerPublicPage(id, PROFILE_NOT_FOUND, (db) => fetchPublicProfilePage(db, id));
});
