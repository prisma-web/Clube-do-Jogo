import pg from "pg";
import { readFile, readdir } from "node:fs/promises";
const db = new pg.Client({
  connectionString:
    "postgresql://clube_local:local-development-only@127.0.0.1:55482/catalog",
});
await db.connect();
try {
  await db.query("BEGIN");
  await db.query(`CREATE SCHEMA IF NOT EXISTS auth;
 DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb NOT NULL DEFAULT '{}');
 CREATE TABLE IF NOT EXISTS auth.mfa_factors(user_id uuid,status text);
 CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'authenticated'::text $$;
 CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('email',current_setting('request.jwt.claim.email',true)) $$;
 CREATE PUBLICATION supabase_realtime;
 GRANT USAGE ON SCHEMA public,auth TO authenticated;`);
  const files = [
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
  ];
  for (const file of files) {
    console.log("apply", file);
    const sql = await readFile(
      new URL(`./legacy/${file}`, import.meta.url),
      "utf8",
    );
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ""));
  }
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES('10000000-0000-4000-8000-000000000001','one@local.test'),('10000000-0000-4000-8000-000000000002','two@local.test')",
  );
  await db.query(
    "GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public,auth TO authenticated",
  );
  for (const name of (
    await readdir(new URL("../../supabase/migrations/", import.meta.url))
  )
    .filter((n) => n.startsWith("20260908") && n.endsWith(".sql"))
    .sort()) {
    const migration = await readFile(
      new URL(`../../supabase/migrations/${name}`, import.meta.url),
      "utf8",
    );
    await db.query(migration.replace(/^\s*(BEGIN|COMMIT);/gm, ""));
  }
  await db.query(
    "GRANT SELECT,INSERT,UPDATE,DELETE ON clubs,club_memberships,club_settings,club_cycles,club_boosts,club_invites,club_audit_events,club_reports,account_preferences,user_blocks,theme_catalog,checkout_orders,club_theme_licenses TO authenticated",
  );
  await db.query(
    "SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true)",
  );
  const {
    rows: [club],
  } = await db.query(
    "SELECT * FROM public.create_club('First club','first-club')",
  );
  const {
    rows: [cap],
  } = await db.query("SELECT club_capabilities($1) AS value", [club.id]);
  if (cap.value.max_members !== 10) throw new Error("Unexpected member cap");
  await db.query(
    "SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true)",
  );
  const hidden = await db.query("SELECT * FROM clubs WHERE id=$1", [club.id]);
  if (hidden.rowCount) throw new Error("Cross-club leak");
  async function denied(sql: string, params: unknown[] = []) {
    await db.query("SAVEPOINT denied_operation");
    let failed = false;
    try {
      await db.query(sql, params);
    } catch {
      failed = true;
    }
    await db.query("ROLLBACK TO SAVEPOINT denied_operation");
    if (!failed) throw new Error(`Expected denial: ${sql}`);
  }
  await denied("SELECT club_capabilities($1)", [club.id]);
  await denied(
    "INSERT INTO games(title,duration_hours) VALUES('Unauthorized catalog write',1)",
  );
  await denied(
    "SELECT set_user_role('10000000-0000-4000-8000-000000000002','admin')",
  );
  await db.query("RESET ROLE");
  const {
    rows: [order],
  } = await db.query(
    "INSERT INTO checkout_orders(club_id,buyer_id,product,months,amount_cents) VALUES($1,'10000000-0000-4000-8000-000000000001','premium',1,1000) RETURNING id",
    [club.id],
  );
  await db.query("SELECT fulfill_order('test-paid',$1,'paid',1000)", [
    order.id,
  ]);
  await db.query("SELECT fulfill_order('test-paid',$1,'paid',1000)", [
    order.id,
  ]);
  const boosts = await db.query(
    "SELECT count(*)::int AS total FROM club_boosts WHERE order_id=$1",
    [order.id],
  );
  if (boosts.rows[0].total !== 1) throw new Error("Duplicate fulfillment");
  await db.query("SELECT fulfill_order('test-refund',$1,'refunded',1000)", [
    order.id,
  ]);
  await db.query("SELECT fulfill_order('late-paid',$1,'paid',1000)", [
    order.id,
  ]);
  const {
    rows: [refunded],
  } = await db.query("SELECT status FROM checkout_orders WHERE id=$1", [
    order.id,
  ]);
  if (refunded.status !== "refunded")
    throw new Error("Late payment restored refund");
  console.log(
    "PASS: migrations, club creation, cross-club RLS, catalog write denial, retired global admin, webhook idempotency and refund ordering",
  );
} finally {
  await db.query("ROLLBACK");
  await db.end();
}
