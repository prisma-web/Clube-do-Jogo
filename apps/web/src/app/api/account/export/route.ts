import { untypedClient } from "@clube-do-jogo/data";
import { identityRoute } from "@/lib/api-route";
import { eachAtOnce } from "@/lib/at-once";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const TABLES_AT_ONCE = 6;

export const GET = identityRoute(async function GET() {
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
    ["game_logs", "user_id", "id"],
    ["game_statuses", "user_id", "game_id"],
    ["game_lists", "owner_id", "id"],
    ["game_list_items", "game_lists.owner_id", "list_id,game_id"],
    ["account_preferences", "user_id", "user_id"],
    ["club_memberships", "user_id", "club_id"],
    ["votes", "user_id", "id"],
    ["club_comments", "user_id", "id"],
    ["comment_reactions", "user_id", "id"],
    ["cycle_note_snapshots", "user_id", "club_id,cycle_month,note_id"],
    ["cycle_progress_snapshots", "user_id", "id"],
    ["user_reward_grants", "user_id", "id"],
    ["user_blocks", "user_id", "blocked_user_id"],
    ["club_reports", "reporter_id", "id"],
    ["checkout_orders", "buyer_id", "id"],
    ["account_deletion_requests", "user_id", "user_id"],
  ];
  let size = 0;
  let refusal = null as Response | null;
  for (const [table] of tables) result[table] = [];
  await eachAtOnce(tables, TABLES_AT_ONCE, async ([table, column, sort]) => {
    const rows: unknown[] = [];
    const owner = column.split(".").slice(0, -1);
    for (let from = 0; !refusal; from += 10) {
      let query = untypedClient(db)
        .from(table)
        .select(["*", ...owner.map((parent) => `${parent}!inner()`)].join())
        .eq(column, user.id);
      for (const key of sort.split(",")) query = query.order(key);
      const { data, error } = await query.range(from, from + 9);
      if (error) {
        refusal ??= Response.json(
          { error: "Não foi possível completar a exportação." },
          { status: 503 },
        );
        return "stop";
      }
      size += Buffer.byteLength(JSON.stringify(data));
      if (size > 20_000_000 || from >= 100000) {
        refusal ??= Response.json(
          { error: "Exportação extensa: solicite uma exportação assistida." },
          { status: 413 },
        );
        return "stop";
      }
      rows.push(...data);
      if (data.length < 10) break;
    }
    result[table] = rows;
    return "next";
  });
  if (refusal) return refusal;
  return Response.json(result, {
    headers: {
      "Content-Disposition": 'attachment; filename="meus-dados.json"',
      "Cache-Control": "no-store",
    },
  });
});
