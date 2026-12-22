import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { localEnvironment } from "../local-supabase/environment.mjs";

const env = localEnvironment();
const base = process.env.LINK_PREVIEW_BASE || "http://127.0.0.1:43135";
if (!["127.0.0.1", "localhost"].includes(new URL(base).hostname)) throw new Error("Only a local web server is allowed");
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BOT = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const suffix = Date.now().toString(36);
const secret = (what: string) => `Segredo ${what} ${suffix}`;
const token = (name: string) => `${name}${suffix}`.padEnd(43, "x").slice(0, 43);
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const users: string[] = [];
const clubs: string[] = [];
const ids = { open: "", locked: "", privateList: "", followersList: "", publicList: "", archived: `arquivado-${suffix}`, live: `aberto-${suffix}` };
const tokens = { valid: token("valido"), revoked: token("revogado"), expired: token("expirado"), archived: token("arquivado") };

async function person(name: string, locked: boolean) {
  const created = await admin.auth.admin.createUser({
    email: `${name.toLowerCase().replace(/\W+/g, "-")}@previews.local.test`,
    password: `local-only-${randomUUID()}`,
    email_confirm: true,
    user_metadata: { name },
  });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  users.push(id);
  await must(admin.from("profiles").upsert({ id, name, bio: `${name} bio` }));
  await must(admin.from("account_preferences").upsert({ user_id: id, profile_locked: locked }));
  return id;
}

async function must<T extends { error: unknown }>(query: PromiseLike<T>): Promise<T> {
  const result = await query;
  if (result.error) throw result.error;
  return result;
}

async function list(owner: string, title: string, visibility: string) {
  const id = randomUUID();
  await must(admin.from("game_lists").insert({ id, owner_id: owner, title, visibility }));
  const { data } = await must(admin.from("games").select("id").not("image_url", "is", null).limit(1));
  await must(admin.from("game_list_items").insert({ list_id: id, game_id: data![0].id, position: 1 }));
  return id;
}

async function club(slug: string, name: string, owner: string, archived: boolean) {
  const id = randomUUID();
  clubs.push(id);
  await must(admin.from("clubs").insert({ id, slug, name, created_by: owner, archived_at: archived ? new Date().toISOString() : null }));
  await must(admin.from("club_memberships").insert({ club_id: id, user_id: owner, role: "owner", status: "active" }));
  return id;
}

async function invite(clubId: string, by: string, value: string, change: { expires_at?: string; revoked_at?: string } = {}) {
  const expires = new Date(Date.now() + 86_400_000).toISOString();
  await must(admin.from("club_invites").insert({ club_id: clubId, token_hash: hash(value), invited_by: by, expires_at: expires, ...change }));
}

before(async () => {
  ids.open = await person(secret("Aberta"), false);
  ids.locked = await person(secret("Fechada"), true);
  ids.privateList = await list(ids.open, secret("Lista privada"), "private");
  ids.followersList = await list(ids.open, secret("Lista de seguidores"), "followers");
  ids.publicList = await list(ids.open, secret("Lista pública"), "public");
  const live = await club(ids.live, secret("Clube aberto"), ids.open, false);
  const archived = await club(ids.archived, secret("Clube arquivado"), ids.open, true);
  await invite(live, ids.open, tokens.valid);
  await invite(live, ids.open, tokens.revoked, { revoked_at: new Date().toISOString() });
  await invite(live, ids.open, tokens.expired, { expires_at: new Date(Date.now() - 60_000).toISOString() });
  await invite(archived, ids.open, tokens.archived);
});

after(async () => {
  for (const table of ["club_invites", "club_memberships", "club_settings"]) await must(admin.from(table).delete().in("club_id", clubs));
  await must(admin.from("clubs").delete().in("id", clubs));
  await must(admin.from("game_lists").delete().in("owner_id", users));
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw error;
  }
});

interface Preview {
  status: number;
  html: string;
  tags: Record<string, string>;
}

async function preview(path: string): Promise<Preview> {
  const response = await fetch(new URL(path, base), { headers: { "user-agent": BOT } });
  const html = await response.text();
  const head = html.slice(0, html.indexOf("</head>"));
  const tags = Object.fromEntries(
    [...head.matchAll(/<meta (?:property|name)="((?:og|twitter):[^"]+|description)" content="([^"]*)"/g)].map(([, key, value]) => [key, value]),
  );
  const title = /<title>([^<]*)<\/title>/.exec(head)?.[1];
  if (title) tags.title = title;
  return { status: response.status, html, tags };
}

async function settled(path: string): Promise<Preview> {
  for (let attempt = 1; ; attempt += 1) {
    const found = await preview(path);
    if (found.tags["og:title"] || attempt === 3) return found;
  }
}

const withoutUrl = ({ tags }: Preview) => Object.fromEntries(Object.entries(tags).filter(([key]) => key !== "og:url"));

async function imageAnswer(kind: string, id: string) {
  const response = await fetch(new URL(`/api/og/${kind}/${id}/x.jpg`, base), { redirect: "manual", headers: { "user-agent": BOT } });
  await response.body?.cancel();
  return { status: response.status, location: response.headers.get("location"), cache: response.headers.get("cache-control") };
}

function assertHidden(found: Preview, nothing: Preview, label: string) {
  assert.equal(found.status, 200, label);
  assert.deepEqual(withoutUrl(found), withoutUrl(nothing), label);
  assert.ok(!found.html.includes("Segredo"), `${label} leaks a name`);
}

test("the open profile and the public list do show, so the hidden cases below are meaningful", async () => {
  const profile = await preview(`/perfil/${ids.open}`);
  assert.equal(profile.tags["og:title"], secret("Aberta"));
  assert.match(profile.tags["og:image"], new RegExp(`/api/og/perfil/${ids.open}/[0-9a-z]+\\.jpg$`));
  const shared = await preview(`/listas/${ids.publicList}`);
  assert.equal(shared.tags["og:title"], secret("Lista pública"));
  const clubPage = await preview(`/c/${ids.live}`);
  assert.equal(clubPage.tags["og:title"], secret("Clube aberto"));
  const invited = await preview(`/convite/${tokens.valid}`);
  assert.equal(invited.tags["og:title"], secret("Clube aberto"));
  assert.equal(invited.tags["og:description"], `${secret("Aberta")} convidou você · 1 membro`);
});

test("a closed profile reads exactly like one that does not exist, in the page and in the image", async () => {
  const nothing = await settled(`/perfil/${randomUUID()}`);
  assert.equal(nothing.tags["og:title"], "Clube do Jogo");
  assertHidden(await settled(`/perfil/${ids.locked}`), nothing, "closed profile");
  assert.deepEqual(await imageAnswer("perfil", ids.locked), await imageAnswer("perfil", randomUUID()));
});

test("private and followers-only lists read like a missing list", async () => {
  const nothing = await settled(`/listas/${randomUUID()}`);
  for (const id of [ids.privateList, ids.followersList]) {
    assertHidden(await settled(`/listas/${id}`), nothing, id);
    assert.deepEqual(await imageAnswer("lista", id), await imageAnswer("lista", randomUUID()));
  }
});

test("an archived club reads like an unknown slug", async () => {
  const nothing = await settled(`/c/nada-${suffix}`);
  assertHidden(await settled(`/c/${ids.archived}`), nothing, "archived club");
  assert.deepEqual(await imageAnswer("clube", ids.archived), await imageAnswer("clube", `nada-${suffix}`));
});

test("revoked, expired and archived-club invites read like a made-up token", async () => {
  const nothing = await settled(`/convite/${token("inventado")}`);
  for (const value of [tokens.revoked, tokens.expired, tokens.archived]) assertHidden(await settled(`/convite/${value}`), nothing, value);
});

test("the neutral image answer is the site picture with a short cache", async () => {
  const answer = await imageAnswer("perfil", ids.locked);
  assert.equal(answer.status, 307);
  assert.match(answer.location ?? "", /\/api\/og\/site\/inicio\/[0-9a-z]+\.jpg$/);
  assert.equal(answer.cache, "public, max-age=60, s-maxage=60");
});
