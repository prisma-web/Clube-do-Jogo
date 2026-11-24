import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestUserId } from "@/lib/request-user";
function acceptErrorMessage(message: string) {
  if (/email mismatch/i.test(message))
    return "Este convite foi enviado para outro e-mail. Entre com a conta convidada.";
  if (/membership blocked/i.test(message))
    return "Sua participação neste clube foi bloqueada por um administrador.";
  if (/member limit/i.test(message))
    return "O clube atingiu o limite de membros. Peça a um administrador para liberar uma vaga.";
  if (/expired|invalid invite/i.test(message))
    return "Este convite expirou ou foi revogado. Peça um novo link.";
  if (/unavailable club/i.test(message))
    return "Este clube não está mais disponível.";
  return "Não foi possível entrar. O convite pode ter expirado ou o clube atingiu o limite.";
}
function hash(token: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
}
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const digest = hash(token);
  if (!digest)
    return Response.json({ error: "Convite inválido." }, { status: 404 });
  const admin = createAdminClient();
  if (!admin)
    return Response.json({ error: "Convites indisponíveis." }, { status: 503 });
  const { data } = await admin
    .from("club_invites")
    .select(
      "club_id,invited_by,expires_at,revoked_at,uses,max_uses,clubs!inner(name)",
    )
    .eq("token_hash", digest)
    .is("clubs.archived_at", null)
    .maybeSingle();
  // expires_at null = never expires, max_uses null = unlimited (20261127020000_phase2_invites.sql).
  if (
    !data ||
    data.revoked_at ||
    (data.expires_at !== null && Date.parse(data.expires_at) <= Date.now()) ||
    (data.max_uses !== null && data.uses >= data.max_uses)
  )
    return Response.json(
      { error: "Convite expirado ou revogado." },
      { status: 404 },
    );
  const [{ data: sender }, { count }] = await Promise.all([
    admin
      .from("profiles")
      .select("name")
      .eq("id", data.invited_by)
      .maybeSingle(),
    admin
      .from("club_memberships")
      .select("user_id", { count: "exact", head: true })
      .eq("club_id", data.club_id)
      .eq("status", "active"),
  ]);
  return Response.json(
    {
      club: data.clubs,
      sender: sender?.name || "Um membro",
      memberCount: count,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const digest = hash(token);
  if (!digest)
    return Response.json({ error: "Convite inválido." }, { status: 400 });
  const db = await createClient();
  const userId = await requestUserId(db);
  const user = userId ? { id: userId } : null;
  if (!user)
    return Response.json({ error: "Entre na sua conta." }, { status: 401 });
  const { data: id, error } = await db.rpc("accept_club_invite", {
    invite_hash: digest,
  });
  if (error)
    return Response.json(
      { error: acceptErrorMessage(error.message) },
      {
        status: 409,
      },
    );
  const { data: club } = await db
    .from("clubs")
    .select("slug")
    .eq("id", id)
    .single();
  return Response.json({ slug: club?.slug });
}
