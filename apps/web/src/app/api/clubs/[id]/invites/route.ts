import { createHash, randomBytes } from "node:crypto";
import { identityRoute } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerSiteUrl } from "@/lib/site-url";
import { uuidPattern } from "@clube/catalog-contracts";
import { databaseErrorResponse, requestUserId } from "@/lib/request-user";
export const POST = identityRoute(async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!uuidPattern.test(id))
    return Response.json({ error: "Clube inválido." }, { status: 400 });
  let options: { email?: string; maxUses?: number; expiresDays?: number } = {};
  try {
    const body = await request.text();
    if (body.length > 2048) throw Error();
    options = body ? JSON.parse(body) : {};
    if (!options || typeof options !== "object" || Array.isArray(options))
      throw Error();
  } catch {
    return Response.json({ error: "Convite inválido." }, { status: 400 });
  }
  const uses = options.maxUses ?? 1,
    days = options.expiresDays ?? 7;
  if (
    !Number.isInteger(uses) ||
    uses < 1 ||
    uses > 50 ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 30 ||
    (options.email !== undefined &&
      (typeof options.email !== "string" ||
        options.email.length > 254 ||
        !/^\S+@\S+\.\S+$/.test(options.email)))
  )
    return Response.json(
      { error: "Confira o e-mail, os usos (1–50) e a validade (1–30 dias)." },
      { status: 400 },
    );
  const db = await createClient();
  const userId = await requestUserId(db);
  const user = userId ? { id: userId } : null;
  if (!user)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  const { data: member } = await db
    .from("club_memberships")
    .select("role")
    .eq("club_id", id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  const { data: settings } = await db
    .from("club_settings")
    .select("member_invites")
    .eq("club_id", id)
    .maybeSingle();
  if (!member || (member.role === "member" && !settings?.member_invites))
    return Response.json(
      { error: "Sem permissão para convidar." },
      { status: 403 },
    );
  const admin = createAdminClient();
  if (!admin)
    return Response.json({ error: "Convites indisponíveis." }, { status: 503 });
  const token = randomBytes(32).toString("base64url");
  const { error } = await admin.from("club_invites").insert({
    club_id: id,
    token_hash: createHash("sha256").update(token).digest("hex"),
    invited_by: user.id,
    expires_at: new Date(Date.now() + days * 86400000).toISOString(),
    max_uses: uses,
    email: options.email?.trim().toLowerCase() || null,
  });
  if (error)
    return databaseErrorResponse(error, "Não foi possível criar o convite.");
  return Response.json(
    {
      url: `${getServerSiteUrl(new URL(request.url).origin)}/convite/${token}`,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
