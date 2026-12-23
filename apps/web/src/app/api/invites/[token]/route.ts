import { createHash } from "node:crypto";
import { identityRoute } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";
import { inviteAcceptFailure } from "@/lib/invite-accept";
import { answerInvite } from "@/lib/visitor-page";
function hash(token: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
}
export const GET = identityRoute(async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  return answerInvite(request, token);
});
export const POST = identityRoute(async function POST(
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
  const { data: id, error, status } = await db.rpc("accept_club_invite", {
    invite_hash: digest,
  });
  if (error) {
    const failure = inviteAcceptFailure(status, error.message);
    return Response.json({ error: failure.error }, { status: failure.status });
  }
  const { data: club } = await db
    .from("clubs")
    .select("slug")
    .eq("id", id)
    .single();
  return Response.json({ slug: club?.slug });
});
