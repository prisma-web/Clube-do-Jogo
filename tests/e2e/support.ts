import { expect, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { localEnvironment } from "../../infra/local-supabase/environment.mjs";

// Every write in this suite goes to the isolated local Supabase that Harbor runs. The guard in
// localEnvironment() refuses anything that is not the local stack on 54381. `supabase status` is slow, so
// the first process (global setup) asks once and the workers it spawns inherit the answer.
const env: ReturnType<typeof localEnvironment> = process.env
  .CLUBE_E2E_SUPABASE_ENV
  ? JSON.parse(process.env.CLUBE_E2E_SUPABASE_ENV)
  : localEnvironment();
process.env.CLUBE_E2E_SUPABASE_ENV = JSON.stringify(env);
if (env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54381")
  throw Error("E2E writes are restricted to the isolated local Supabase");
export const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
export const DATABASE_URL =
  "postgresql://postgres:postgres@127.0.0.1:54382/postgres";
export const MAILPIT_URL = "http://127.0.0.1:54384";
export const PASSWORD = "local-test-not-production1!";

export const admin: SupabaseClient = createClient(
  SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);

/** Accounts made by the suite: `e2e-<run>-<name>-<n>@local.test`, removed by the global teardown. */
export const RUN_ID = (process.env.CLUBE_E2E_RUN_ID || "manual")
  .replace(/[^a-z0-9]/gi, "")
  .slice(-10)
  .toLowerCase();
export const ACCOUNT_PREFIX = `e2e-${RUN_ID}-`;
let sequence = 0;
export function testEmail(name: string) {
  return `${ACCOUNT_PREFIX}${name}-${Date.now().toString(36)}${sequence++}@local.test`;
}

export type Account = { email: string; id: string; name: string };
export async function createAccount(name: string): Promise<Account> {
  const email = testEmail(name.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { name },
  });
  if (error) throw error;
  return { email, id: data.user.id, name };
}

/** Client navigations wait for the dev server to compile and render the next route. */
export const NAVIGATION = { timeout: 60000 };

export const BOOT_SPLASH = '[aria-label="Abrindo o Clube do Jogo"]';
/** The shared dev server compiles routes on first hit: wait for the boot splash to go away. */
export async function settle(page: Page) {
  await expect(page.locator(BOOT_SPLASH)).toHaveCount(0, { timeout: 60000 });
}

/** Opens a game page and waits for its title (the page loads its data after the shell). */
export async function openGame(
  page: Page,
  game: { id: string; title: string },
) {
  await page.goto(`/jogos/${game.id}`);
  await settle(page);
  await expect(
    page.getByRole("heading", { level: 1, name: game.title }),
  ).toBeVisible({
    timeout: 60000,
  });
}

/** Hides the quick voting deck that opens itself over club screens when there are games to rate. */
export async function hideQuickVoting(page: Page) {
  await page.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent =
      '[aria-labelledby="quick-voting-title"]{display:none!important}';
    document.addEventListener("DOMContentLoaded", () =>
      document.head.appendChild(style),
    );
  });
}

export async function fillLogin(page: Page, email: string) {
  await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

/** Signs in through /entrar and waits for the destination (`/clubes` unless `next` says otherwise). */
export async function signIn(page: Page, account: Account, next?: string) {
  await page.goto(
    next ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar",
  );
  await fillLogin(page, account.email);
  await expect
    .poll(
      async () =>
        (await page.context().cookies()).some((c) =>
          c.name.includes("auth-token"),
        ),
      { timeout: 30000 },
    )
    .toBe(true);
  if (next) await expect(page).toHaveURL(new RegExp(escape(next) + "$"));
  else await expect(page).toHaveURL(/\/clubes$/, { timeout: 30000 });
}

/** A fresh signed-in browser context (its own cookies) for a second person. */
export async function signedInPage(browser: Browser, account: Account) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, account);
  return page;
}

export function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A catalog game by exact title, through the public search API (projects it into `games`). */
export async function catalogGame(page: Page, title: string) {
  const response = await page.request.get(
    `/api/search?q=${encodeURIComponent(title)}`,
  );
  expect(response.ok()).toBe(true);
  const games = (await response.json()) as { id: string; title: string }[];
  const game = games.find((g) => g.title === title);
  if (!game) throw Error(`Catalog game not found: ${title}`);
  return game;
}

/** Creates a club through the UI from /clubes and returns its slug and id. */
export async function createClub(page: Page, name: string) {
  await page.goto("/clubes");
  await settle(page);
  await page
    .getByRole("button", { name: /Criar clube/ })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Nome do clube" }).fill(name);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Criar clube", exact: true })
    .click();
  await expect(page).toHaveURL(/\/c\/[^/?]+$/, { timeout: 60000 });
  const slug = new URL(page.url()).pathname.split("/")[2];
  const { data, error } = await admin
    .from("clubs")
    .select("id")
    .eq("slug", slug)
    .single();
  if (error) throw error;
  return { slug, id: data.id as string, name };
}

/** A Supabase client signed in as the account, for setup through the same RPCs the app calls. */
export async function userClient(account: Account) {
  const client = createClient(SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({
    email: account.email,
    password: PASSWORD,
  });
  if (error) throw error;
  return client;
}

/**
 * Setup shortcut (the UI path has its own test in clubs.spec.ts): a club owned by `owner`, other accounts
 * as active members and, with `game`, a cycle started on it.
 */
export async function clubFixture(
  owner: Account,
  name: string,
  { members = [], game }: { members?: Account[]; game?: { id: string } } = {},
) {
  const client = await userClient(owner);
  const slug = `${name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}-${crypto.randomUUID().slice(0, 8)}`;
  const { data, error } = await client.rpc("create_club", {
    club_name: name,
    club_slug: slug,
  });
  if (error) throw error;
  const club = { ...(data as { id: string; slug: string }), name };
  for (const member of members) await addMember(club.id, member.id);
  if (game) {
    const result = await client.rpc("set_scoped_club_game", {
      target_club: club.id,
      selected_game_id: game.id,
      mode: "next",
    });
    if (result.error) throw result.error;
  }
  return club;
}

/** Adds an account to a club as an active member through the database (setup shortcut). */
export async function addMember(clubId: string, userId: string) {
  await sql(
    `insert into public.club_memberships (club_id, user_id, role, status)
     values ($1, $2, 'member', 'active')
     on conflict (club_id, user_id) do update set status = 'active'`,
    [clubId, userId],
  );
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
) {
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(text, values)).rows as T[];
  } finally {
    await db.end();
  }
}

/** The latest message Mailpit received for an address (HTML or text body). */
export async function latestMail(email: string, format: "html" | "txt") {
  const response = await fetch(
    `${MAILPIT_URL}/view/latest.${format}?query=${encodeURIComponent("to:" + email)}`,
  );
  return response.ok ? response.text() : "";
}
