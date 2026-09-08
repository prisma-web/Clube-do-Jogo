import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
const env = Object.fromEntries(
  (
    await readFile(
      new URL("../../apps/web/.env.local", import.meta.url),
      "utf8",
    )
  )
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
if (url !== "http://127.0.0.1:54381")
  throw Error("Only the isolated local auth fixture is allowed");
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const suffix = Date.now().toString(36);
const users: ReturnType<typeof createClient>[] = [];
const ids: string[] = [];
async function account(email: string) {
  const created = await admin.auth.admin.createUser({
    email,
    password: "local-test-not-production1!",
    email_confirm: true,
    user_metadata: { name: email.split("@")[0] },
  });
  if (created.error) throw created.error;
  ids.push(created.data.user.id);
  const client = createClient(url, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const login = await client.auth.signInWithPassword({
    email,
    password: "local-test-not-production1!",
  });
  if (login.error) throw login.error;
  users.push(client);
  return client;
}
const owner = await account(`owner-${suffix}@local.test`);
const member = await account(`member-${suffix}@local.test`);
const stranger = await account(`stranger-${suffix}@local.test`);
const club = await owner.rpc("create_club", {
  club_name: "Test club",
  club_slug: `test-${suffix}`,
});
assert.ifError(club.error);
const clubId = club.data.id;
const clubB = await stranger.rpc("create_club", {
  club_name: "Other club",
  club_slug: `other-${suffix}`,
});
assert.ifError(clubB.error);
assert.equal(
  (await stranger.from("clubs").select("id").eq("id", clubId)).data?.length,
  0,
);
assert.ok(
  (await stranger.rpc("club_capabilities", { target_club: clubId })).error,
);
assert.ok(
  (
    await owner.rpc("manage_club_member", {
      target_club: clubB.data.id,
      target_user: ids[2],
      action: "member",
    })
  ).error,
);
const invite = await admin
  .from("club_invites")
  .insert({
    club_id: clubId,
    invited_by: ids[0],
    token_hash: `local-${suffix}`,
    expires_at: new Date(Date.now() + 3600000).toISOString(),
    max_uses: 1,
  })
  .select("id")
  .single();
assert.ifError(invite.error);
const joins = await Promise.all([
  member.rpc("accept_club_invite", { invite_hash: `local-${suffix}` }),
  member.rpc("accept_club_invite", { invite_hash: `local-${suffix}` }),
]);
joins.forEach((r) => assert.ifError(r.error));
assert.equal(
  (
    await admin
      .from("club_invites")
      .select("uses")
      .eq("id", invite.data.id)
      .single()
  ).data?.uses,
  1,
);
assert.ok(
  (await stranger.rpc("accept_club_invite", { invite_hash: `local-${suffix}` }))
    .error,
);
const games = await admin
  .from("games")
  .insert(
    Array.from({ length: 5 }, (_, i) => ({
      title: `Fixture ${suffix} ${i}`,
      duration_hours: null,
    })),
  )
  .select("id");
assert.ifError(games.error);
const gameIds = games.data!.map((g) => g.id);
assert.ok(
  (
    await member
      .from("games")
      .update({ title: "Hostile write" })
      .eq("id", gameIds[0])
  ).error,
);
const first = await owner.rpc("set_scoped_club_game", {
  target_club: clubId,
  selected_game_id: gameIds[0],
  mode: "current",
});
assert.ifError(first.error);
const nextKey = new Date(`${first.data.month}-01T00:00:00Z`);
nextKey.setUTCMonth(nextKey.getUTCMonth() + 1);
const voteMonth = nextKey.toISOString().slice(0, 7);
const votes = await Promise.all(
  gameIds.slice(1).map((game_id) =>
    member.from("votes").insert({
      club_id: clubId,
      user_id: ids[1],
      game_id,
      vote_month: voteMonth,
      choice: "would_play",
    }),
  ),
);
assert.equal(
  votes.filter((v) => !v.error).length,
  3,
  `Concurrent vote cap: ${JSON.stringify(votes.map((v) => v.error))}`,
);
assert.ok(
  (
    await member
      .from("club_settings")
      .update({ vote_limit: 10, vote_limit_custom: true })
      .eq("club_id", clubId)
  ).data === null,
);
assert.ok(
  (
    await owner
      .from("club_settings")
      .update({ vote_limit: 10, vote_limit_custom: true })
      .eq("club_id", clubId)
  ).error,
  "Admin cannot exceed plan",
);
assert.ifError(
  (
    await member
      .from("backlogs")
      .insert({ user_id: ids[1], game_id: gameIds[0] })
  ).error,
);
assert.equal(
  (await owner.from("backlogs").select("id").eq("user_id", ids[1])).data
    ?.length,
  0,
  "Private library",
);
assert.ifError(
  (
    await member
      .from("account_preferences")
      .upsert({ user_id: ids[1], library_visibility: "club_members" })
  ).error,
);
assert.equal(
  (await owner.from("backlogs").select("id").eq("user_id", ids[1])).data
    ?.length,
  1,
  "Opt-in sharing",
);
assert.equal(
  (await stranger.from("backlogs").select("id").eq("user_id", ids[1])).data
    ?.length,
  0,
  "Sharing is not public",
);
const next = await owner.rpc("set_scoped_club_game", {
  target_club: clubId,
  selected_game_id: gameIds[1],
  mode: "next",
});
assert.ifError(next.error);
assert.equal(
  (
    await owner
      .from("cycle_progress_snapshots")
      .select("id")
      .eq("club_id", clubId)
  ).data?.length,
  2,
  "Snapshot only contains club members",
);
assert.ifError(
  (
    await owner.rpc("scoped_cycle_undo", {
      change_event_id: next.data.undo_event_id,
    })
  ).error,
);
assert.ifError(
  (
    await owner.rpc("scoped_cycle_redo", {
      change_event_id: next.data.undo_event_id,
    })
  ).error,
);
assert.ifError(
  (
    await owner.rpc("manage_club_member", {
      target_club: clubId,
      target_user: ids[1],
      action: "removed",
    })
  ).error,
);
assert.equal(
  (await member.from("club_cycles").select("id").eq("club_id", clubId)).data
    ?.length,
  0,
  "Removal immediately revokes access",
);
assert.equal(
  (await member.from("backlogs").select("id").eq("user_id", ids[1])).data
    ?.length,
  1,
  "Personal data survives removal",
);
assert.ok(
  (
    await owner.rpc("manage_club_member", {
      target_club: clubId,
      target_user: ids[0],
      action: "leave",
    })
  ).error,
  "Owner cannot orphan club",
);
function otp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")]
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(
    (bits.match(/.{8}/g) || []).map((x) => parseInt(x, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const index = hash[19] & 15;
  return String((hash.readUInt32BE(index) & 0x7fffffff) % 1000000).padStart(
    6,
    "0",
  );
}
const factor = await owner.auth.mfa.enroll({
  factorType: "totp",
  friendlyName: `Local test ${suffix}`,
});
assert.ifError(factor.error);
assert.ifError(
  (
    await owner.auth.mfa.challengeAndVerify({
      factorId: factor.data!.id,
      code: otp(factor.data!.totp.secret),
    })
  ).error,
);
await owner.auth.signOut();
assert.ifError(
  (
    await owner.auth.signInWithPassword({
      email: `owner-${suffix}@local.test`,
      password: "local-test-not-production1!",
    })
  ).error,
);
assert.equal(
  (await owner.from("clubs").select("id").eq("id", clubId)).data?.length,
  0,
  "MFA enrollment must enforce AAL2 in RLS",
);
assert.ok(
  (
    await owner.rpc("create_club", {
      club_name: "Bypass MFA",
      club_slug: `bypass-${suffix}`,
    })
  ).error,
  "RPC must also enforce MFA",
);
assert.ifError(
  (
    await owner.auth.mfa.challengeAndVerify({
      factorId: factor.data!.id,
      code: otp(factor.data!.totp.secret),
    })
  ).error,
);
assert.equal(
  (await owner.from("clubs").select("id").eq("id", clubId)).data?.length,
  1,
  "AAL2 restores intended access",
);
assert.ifError(
  (await owner.auth.mfa.unenroll({ factorId: factor.data!.id })).error,
);
console.log(
  "PASS: real Auth/PostgREST, multi-user RLS, invitation races, vote races, private/shared library, cycle snapshots/undo/redo, removal, owner invariants",
);
console.log(`Local fixtures retained for inspection: ${clubId}`);
const savedSession = (await owner.auth.getSession()).data.session!;
const listed = await owner.rpc("list_own_sessions");
assert.ifError(listed.error);
assert.ok(listed.data.some((s: { current: boolean }) => s.current));
assert.ifError((await owner.auth.signOut()).error);
const revokedResponse = await fetch(
  `${url}/rest/v1/clubs?id=eq.${clubId}&select=id`,
  {
    headers: {
      apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${savedSession.access_token}`,
    },
  },
);
assert.deepEqual(
  await revokedResponse.json(),
  [],
  "A signed but revoked JWT must not retain RLS access",
);
console.log("PASS: session listing and immediate revoked-JWT denial");
await Promise.all(users.map((c) => c.auth.signOut()));
