import { fetchPublicListDetail } from "@clube-do-jogo/data";
import { uuidPattern } from "@clube/catalog-contracts";
import { contractJson, identityRoute } from "@/lib/api-route";
import { visitorOnCloudflare } from "@/lib/request-user";
import { WorkerKeysUnavailableError } from "@/lib/request-identity";
import { createClient } from "@/lib/supabase/server";
import { serviceReader } from "@/lib/visitor-game-community";

const json = contractJson<"publicList">();
const PRIVATE = { headers: { "Cache-Control": "private, no-store" } };

export const GET = identityRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  try {
    const detail = uuidPattern.test(id) ? await fetchPublicListDetail((await visitorOnCloudflare()) ? serviceReader() : await createClient(), id) : null;
    return detail ? json(detail, PRIVATE) : json({ error: "Lista não encontrada." }, { status: 404, ...PRIVATE });
  } catch (error) {
    if (error instanceof WorkerKeysUnavailableError) throw error;
    console.error("Não foi possível abrir a lista pública:", error);
    return json({ error: "Tente de novo em alguns instantes." }, { status: 503, ...PRIVATE });
  }
});
