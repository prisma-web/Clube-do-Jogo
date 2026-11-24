import pg from "pg";
import { DATABASE_URL, MAILPIT_URL } from "./support";

/**
 * Removes every account whose e-mail starts with `prefix` (default: this run's `e2e-<run>-`), the clubs
 * those accounts own, their clubs' custom games and every row that pointed at any of them (a seed member's
 * vote in a test club, a follow, a notification). Local database only.
 *
 * Clubs and several club tables have no ON DELETE CASCADE (production never deletes a club), so the
 * cleanup runs with triggers off (`session_replication_role = replica`) and then walks every foreign key
 * until no row points at a deleted one: deleting the dependent row, or nulling the column for ON DELETE
 * SET NULL. Nothing outside the test data references it, so nothing else is touched.
 */
export async function removeTestData(prefix: string, olderThanMinutes = 0) {
  if (!/^e2e-[a-z0-9-]*$/.test(prefix))
    throw Error(`Refusing to clean up an unexpected prefix: ${prefix}`);
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    const { rows: users } = await db.query<{ id: string; email: string }>(
      `select id, email from auth.users
       where email like $1 and created_at <= now() - make_interval(mins => $2)`,
      [`${prefix}%@local.test`, olderThanMinutes],
    );
    if (users.length === 0) return { users: 0, clubs: 0 };
    const ids = users.map((u) => u.id);
    await db.query("begin");
    await db.query("set local session_replication_role = replica");
    const { rows: clubs } = await db.query<{ id: string }>(
      `select id from public.clubs where created_by = any($1)
       or id in (select club_id from public.club_memberships where user_id = any($1) and role = 'owner')`,
      [ids],
    );
    const clubIds = clubs.map((c) => c.id);
    await db.query("delete from public.games where custom_club_id = any($1)", [
      clubIds,
    ]);
    await db.query("delete from public.clubs where id = any($1)", [clubIds]);
    await db.query("delete from public.profiles where id = any($1)", [ids]);
    await db.query("delete from auth.users where id = any($1)", [ids]);
    // Single-column foreign keys in the app and auth schemas.
    const { rows: keys } = await db.query<{
      child: string;
      column: string;
      parent: string;
      parentColumn: string;
      action: string;
      nullable: boolean;
    }>(`
      select c.conrelid::regclass::text as child, a.attname as column,
             c.confrelid::regclass::text as parent, pa.attname as "parentColumn",
             c.confdeltype as action, not a.attnotnull as nullable
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
      join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'f' and array_length(c.conkey, 1) = 1
        and n.nspname in ('public', 'auth')`);
    for (let pass = 0; pass < 20; pass++) {
      let changed = 0;
      for (const key of keys) {
        const column = `t.${quote(key.column)}`;
        const orphan = `${column} is not null and not exists (select 1 from ${key.parent} p where p.${quote(key.parentColumn)} = ${column})`;
        const statement =
          key.action === "n" && key.nullable
            ? `update ${key.child} t set ${quote(key.column)} = null where ${orphan}`
            : `delete from ${key.child} t where ${orphan}`;
        changed += (await db.query(statement)).rowCount || 0;
      }
      if (changed === 0) break;
    }
    // profiles.backdrop_game_ids is an array, not a foreign key.
    await db.query(
      `update public.profiles set backdrop_game_ids = array(
         select g from unnest(backdrop_game_ids) g where exists (select 1 from public.games where id = g))
       where backdrop_game_ids is not null
         and exists (select 1 from unnest(backdrop_game_ids) g where not exists (select 1 from public.games where id = g))`,
    );
    await db.query("commit");
    await Promise.all(
      users.map((u) =>
        fetch(
          `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${u.email}"`)}`,
          { method: "DELETE" },
        ).catch(() => undefined),
      ),
    );
    return { users: users.length, clubs: clubIds.length };
  } catch (error) {
    await db.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await db.end();
  }
}

function quote(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`;
}
