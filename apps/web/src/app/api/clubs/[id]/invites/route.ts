import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerSiteUrl } from "@/lib/site-url";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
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
  const { error } = await admin
    .from("club_invites")
    .insert({
      club_id: id,
      token_hash: createHash("sha256").update(token).digest("hex"),
      invited_by: user.id,
      expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      max_uses: 1,
    });
  if (error)
    return Response.json(
      { error: "Não foi possível criar o convite." },
      { status: 500 },
    );
  return Response.json(
    {
      url: `${getServerSiteUrl(new URL(request.url).origin)}/convite/${token}`,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
