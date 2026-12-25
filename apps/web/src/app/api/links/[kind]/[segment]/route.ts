import { visitorLabels } from "@clube-do-jogo/domain";
import { identityRoute } from "@/lib/api-route";
import { isLinkKind, resolveLinkStrictly } from "@/lib/links";
import { WorkerKeysUnavailableError } from "@/lib/request-identity";
import { VisitorDatabasePausedError } from "@/lib/visitor-database";

const PRIVATE = { "Cache-Control": "private, no-store" };
const NOT_FOUND = "Link não encontrado.";

export const GET = identityRoute(async (_request: Request, { params }: { params: Promise<{ kind: string; segment: string }> }) => {
  const { kind, segment } = await params;
  if (!isLinkKind(kind)) return Response.json({ error: NOT_FOUND }, { status: 404, headers: PRIVATE });
  try {
    const found = await resolveLinkStrictly(kind, segment);
    return found ? Response.json(found, { headers: PRIVATE }) : Response.json({ error: NOT_FOUND }, { status: 404, headers: PRIVATE });
  } catch (error) {
    if (error instanceof WorkerKeysUnavailableError) throw error;
    if (error instanceof VisitorDatabasePausedError)
      return Response.json({ error: visitorLabels.paused }, { status: 429, headers: { ...PRIVATE, "Retry-After": String(error.retryAfterSeconds) } });
    console.error("Não foi possível abrir o link:", error);
    return Response.json({ error: visitorLabels.failed }, { status: 503, headers: PRIVATE });
  }
});
