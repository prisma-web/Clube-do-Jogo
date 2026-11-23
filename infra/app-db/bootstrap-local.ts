import pg from "pg";
import { readFile, readdir } from "node:fs/promises";
// This command deliberately cannot target the linked production project.
const db = new pg.Client({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:54382/postgres",
});
await db.connect();
try {
  await db.query("BEGIN");
  await db.query(
    "CREATE TABLE IF NOT EXISTS public.local_bootstrap_history(name text PRIMARY KEY,applied_at timestamptz DEFAULT now())",
  );
  await db.query(
    "REVOKE ALL ON public.local_bootstrap_history FROM authenticated,anon",
  );
  const legacy = [
    "schema.sql",
    "migration_add_game_rating_release_year.sql",
    "migration_add_igdb_id.sql",
    "migration_remove_vote_month.sql",
    "migration_monthly_club.sql",
    "migration_admin_cycles_game_data.sql",
    "migration_add_game_taxonomy.sql",
    "migration_add_user_platforms.sql",
    "migration_detailed_ratings.sql",
    "migration_preferences_favorites.sql",
    "migration_rewards.sql",
    "migration_push_notifications.sql",
    // Applied by hand in production alongside the master-era supabase migrations.
    "migration_push_notification_events.sql",
    "migration_avatar_crop.sql",
    "migration_user_platforms_visibility.sql",
  ];
  const migrations = (
    await readdir(new URL("../../supabase/migrations/", import.meta.url))
  )
    .filter((n) => n.endsWith(".sql"))
    .sort();
  for (const [root, names] of [
    ["./legacy/", legacy],
    ["../../supabase/migrations/", migrations],
  ] as const) {
    for (const name of names) {
      // Historical production-only reward grants require actual August participants.
      // Do not fabricate that history in a fresh local fixture database.
      if (
        [
          "20260829160000_cosmic_campfire_reward.sql",
          "20260829164500_reward_eligibility.sql",
        ].includes(name)
      )
        continue;
      if (
        (
          await db.query(
            "SELECT 1 FROM public.local_bootstrap_history WHERE name=$1",
            [name],
          )
        ).rowCount
      )
        continue;
      const sql = await readFile(new URL(root + name, import.meta.url), "utf8");
      await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ""));
      await db.query(
        "INSERT INTO public.local_bootstrap_history(name) VALUES($1)",
        [name],
      );
      console.log("applied", name);
    }
  }
  await db.query("NOTIFY pgrst,'reload schema'");
  await db.query("COMMIT");
} catch (error) {
  await db.query("ROLLBACK");
  throw error;
} finally {
  await db.end();
}
