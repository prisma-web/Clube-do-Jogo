import { createClient } from "@/lib/supabase/server";
export async function GET() {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  const result: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email },
  };
  for (const table of [
    "backlogs",
    "favorite_games",
    "completed_games",
    "game_progress",
    "user_platforms",
    "game_notes",
    "account_preferences",
    "club_memberships",
    "votes",
    "club_comments",
    "comment_reactions",
    "cycle_note_snapshots",
    "cycle_progress_snapshots",
    "user_reward_grants",
    "user_blocks",
  ]) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 500) {
      const { data, error } = await db
        .from(table)
        .select("*")
        .eq("user_id", user.id)
        .range(from, from + 499);
      if (error)
        return Response.json(
          { error: "Não foi possível completar a exportação." },
          { status: 503 },
        );
      rows.push(...data);
      if (data.length < 500) break;
      if (rows.length > 100000)
        return Response.json(
          { error: "Exportação extensa: solicite uma exportação assistida." },
          { status: 413 },
        );
    }
    result[table] = rows;
  }
  for (const [table, column] of [
    ["club_reports", "reporter_id"],
    ["checkout_orders", "buyer_id"],
  ] as const) {
    const { data, error } = await db
      .from(table)
      .select("*")
      .eq(column, user.id);
    if (error)
      return Response.json(
        { error: "Não foi possível completar a exportação." },
        { status: 503 },
      );
    result[table] = data;
  }
  return Response.json(result, {
    headers: {
      "Content-Disposition": 'attachment; filename="meus-dados.json"',
      "Cache-Control": "no-store",
    },
  });
}
