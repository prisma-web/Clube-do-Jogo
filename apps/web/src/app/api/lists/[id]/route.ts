import { fetchPublicListDetail } from "@clube-do-jogo/data";
import { identityRoute } from "@/lib/api-route";
import { answerPublicPage } from "@/lib/visitor-page";

export const GET = identityRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return answerPublicPage(id, "Lista não encontrada.", (db) => fetchPublicListDetail(db, id));
});
