import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const env = Object.fromEntries(
  readFileSync("apps/web/.env.local", "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);
if (env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54381")
  throw Error("Only isolated local Supabase is allowed");
const admin = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
const suffix = Date.now().toString(36),
  accounts: { id: string; client: ReturnType<typeof createClient> }[] = [];
for (let start = 0; start < 52; start += 4) {
  const batch = await Promise.all(
    Array.from({ length: Math.min(4, 52 - start) }, async (_, offset) => {
      const email = `load-${suffix}-${start + offset}@local.test`,
        password = "local-test-not-production1!";
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      assert.ifError(error);
      const client = createClient(
        env.NEXT_PUBLIC_SUPABASE_URL,
        env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        { auth: { persistSession: false } },
      );
      assert.ifError(
        (await client.auth.signInWithPassword({ email, password })).error,
      );
      return { id: data.user!.id, client };
    }),
  );
  accounts.push(...batch);
}
const { data: club, error } = await accounts[0].client.rpc("create_club", {
  club_name: `Load ${suffix}`,
  club_slug: `load-${suffix}`,
});
assert.ifError(error);
assert.ifError(
  (
    await admin
      .from("club_memberships")
      .insert(
        accounts.slice(1, 9).map((a) => ({ club_id: club.id, user_id: a.id })),
      )
  ).error,
);
const hash = `load-invite-${suffix}`;
assert.ifError(
  (
    await admin.from("club_invites").insert({
      club_id: club.id,
      invited_by: accounts[0].id,
      token_hash: hash,
      max_uses: 50,
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    })
  ).error,
);
const race = await Promise.all(
  accounts
    .slice(9, 11)
    .map((a) => a.client.rpc("accept_club_invite", { invite_hash: hash })),
);
assert.equal(
  race.filter((r) => !r.error).length,
  1,
  "Only one free slot may be consumed",
);
const { data: order, error: orderError } = await admin
  .from("checkout_orders")
  .insert({
    club_id: club.id,
    buyer_id: accounts[0].id,
    product: "premium",
    months: 1,
    amount_cents: 1000,
  })
  .select("id")
  .single();
assert.ifError(orderError);
assert.ifError(
  (
    await admin.rpc("fulfill_order", {
      event_id: `load-${suffix}`,
      target_order: order!.id,
      event_type: "paid",
      paid_amount: 1000,
    })
  ).error,
);
const joins = await Promise.all(
  accounts
    .slice(1)
    .map((a) => a.client.rpc("accept_club_invite", { invite_hash: hash })),
);
assert.equal(
  joins.filter((r) => !r.error).length,
  49,
  "Exactly 50 including the owner, no concurrent overflow",
);
const { data: members } = await admin
  .from("club_memberships")
  .select("user_id")
  .eq("club_id", club.id)
  .eq("status", "active");
assert.equal(members?.length, 50);
const active = accounts.filter((a) => members!.some((m) => m.user_id === a.id));
const timings = await Promise.all(
  active.map(async (a) => {
    const start = performance.now();
    const result = await a.client
      .from("club_memberships")
      .select("user_id,role")
      .eq("club_id", club.id)
      .eq("status", "active");
    assert.ifError(result.error);
    assert.equal(result.data?.length, 50);
    return performance.now() - start;
  }),
);
for (let i = 1; i <= 10; i++) {
  const other = await accounts[i].client.rpc("create_club", {
    club_name: `Independent ${i}`,
    club_slug: `independent-${suffix}-${i}`,
  });
  assert.ifError(other.error);
  const hidden = await accounts[0].client
    .from("clubs")
    .select("id")
    .eq("id", other.data.id);
  assert.ifError(hidden.error);
  assert.equal(hidden.data?.length, 0);
}
timings.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    event: "load_pass",
    activeMembers: 50,
    independentClubs: 10,
    concurrentReads: 50,
    p50ms: Math.round(timings[25]),
    p95ms: Math.round(timings[47]),
    maxMs: Math.round(timings[49]),
    localFixturesRetained: club.id,
  }),
);
