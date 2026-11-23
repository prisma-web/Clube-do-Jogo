import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
export async function GET() {
  // The proxy already verified the token and ran api_gate (session_assured, MFA, rate limit);
  // the claims (verified locally) give the id and e-mail without an Auth round trip.
  const claims = await getRequestClaims(await createClient());
  if (!claims)
    return Response.json(
      { error: "Entre novamente para exportar seus dados." },
      { status: 401 },
    );
  const user = { id: claims.sub, email: claims.email };
  const db = createAdminClient();
  if (!db)
    return Response.json(
      { error: "Exportação indisponível." },
      { status: 503 },
    );
  const result: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email },
    scope:
      "Dados da conta no servidor. Anotações exclusivamente locais precisam ser exportadas no dispositivo.",
  };
  const tables: [string, string, string][] = [
    ["profiles", "id", "id"],
    ["backlogs", "user_id", "id"],
    ["favorite_games", "user_id", "id"],
    ["completed_games", "user_id", "id"],
    ["game_progress", "user_id", "id"],
    ["user_platforms", "user_id", "id"],
    ["game_notes", "user_id", "id"],
    ["account_preferences", "user_id", "user_id"],
    ["club_memberships", "user_id", "club_id"],
    ["votes", "user_id", "id"],
    ["club_comments", "user_id", "id"],
    ["comment_reactions", "user_id", "id"],
    ["cycle_note_snapshots", "user_id", "id"],
    ["cycle_progress_snapshots", "user_id", "id"],
    ["user_reward_grants", "user_id", "id"],
    ["user_blocks", "user_id", "blocked_user_id"],
    ["club_reports", "reporter_id", "id"],
    ["checkout_orders", "buyer_id", "id"],
    ["account_deletion_requests", "user_id", "user_id"],
  ];
  let size = 0;
  for (const [table, column, sort] of tables) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 10) {
      // Deliberate server-side access: export the subject's own records even after leaving a club.
      // No caller-controlled table, column or user identity is accepted.
      let query = db.from(table).select("*").eq(column, user.id);
      if (table === "cycle_note_snapshots")
        query = query.order("club_id").order("cycle_month").order("note_id");
      else query = query.order(sort);
      const { data, error } = await query.range(from, from + 9);
      if (error)
        return Response.json(
          { error: "Não foi possível completar a exportação." },
          { status: 503 },
        );
      size += Buffer.byteLength(JSON.stringify(data));
      if (size > 20_000_000 || from >= 100000)
        return Response.json(
          { error: "Exportação extensa: solicite uma exportação assistida." },
          { status: 413 },
        );
      rows.push(...data);
      if (data.length < 10) break;
    }
    result[table] = rows;
  }
  return Response.json(result, {
    headers: {
      "Content-Disposition": 'attachment; filename="meus-dados.json"',
      "Cache-Control": "no-store",
    },
  });
}
