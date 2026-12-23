import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { ESLint, Linter, RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { SUPABASE_CLIENT_ALLOWED, supabaseClientPlugin } from "../../eslint/supabase-client.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const languageOptions = { parser: tseslint.parser, ecmaVersion: 2022, sourceType: "module" };
const at = (path) => (code) => ({ code, filename: `${ROOT}${path}` });
const web = at("apps/web/src/components/app-provider.tsx");
const webLib = at("apps/web/src/lib/notes-sync.ts");
const webSupabase = at("apps/web/src/lib/supabase/extra.ts");
const app = at("apps/mobile/src/boot/AppData.tsx");
const appPlatform = at("apps/mobile/src/platform/storage.ts");
const shared = at("packages/client/src/session.tsx");
const blocked = (probe, errors = 1) => ({ ...probe, errors });

test("only the data port may come out of the modules that build a Supabase client", () => {
  new RuleTester({ languageOptions }).run("no-supabase-client", supabaseClientPlugin.rules["no-supabase-client"], {
    valid: [
      web('import { createDataPort } from "@/lib/supabase/client"'),
      webLib('import { createDataPort } from "./supabase/client.ts"'),
      webLib('import { createAdminClient } from "./supabase/admin"'),
      webLib('import { createClient, createVisitorClient } from "@/lib/supabase/server"'),
      webLib('import { bearerToken } from "./supabase/bearer"'),
      web('import { createClient } from "./supabase/client"'),
      web('const load = () => import(`./club/club-sheets`)'),
      web('import type { User } from "@supabase/supabase-js"'),
      web('import { type SupabaseClient } from "@supabase/supabase-js"'),
      app("import { getMobileDataPort, getMobileCf, nativeStorage } from '@/platform'"),
      app("import { getMobileDataPort } from '@/platform/supabase'"),
      app("import { imageUrl } from '@/platform/config'"),
      app("import { createClient } from '@/lib/supabase/client'"),
      shared("import { createDataClient, type DataSupabaseClient } from '@clube-do-jogo/data'"),
      shared("export * from './session'"),
    ],
    invalid: [
      blocked(web('import { createClient } from "@/lib/supabase/client"')),
      blocked(web('import { createClient as db, createDataPort } from "@/lib/supabase/client"')),
      blocked(web('import { createClient } from "../lib/supabase/client"')),
      blocked(web('import { createClient } from "@/lib/supabase/browser"')),
      blocked(web('import { supabasePort } from "@/lib/supabase/legacy-port"')),
      blocked(webLib('import { createClient } from "./supabase/client"')),
      blocked(webLib('import { createClient } from "@/lib/../lib/supabase/client"')),
      blocked(webSupabase('import { createClient } from "./client"')),
      blocked(web('import { createClient } from "@/lib/supabase/client.ts"')),
      blocked(web('import { createClient } from "@/lib/supabase/client.js"')),
      blocked(webLib('import { createBearerClient, bearerToken } from "./supabase/bearer"')),
      blocked(web('import * as supabase from "@/lib/supabase/client"')),
      blocked(web('const load = () => import("@/lib/supabase/client")')),
      blocked(web("const load = () => import(`@/lib/supabase/client`)")),
      blocked(web("const load = () => import(`@supabase/ssr`)")),
      blocked(web("const load = (name) => import(`@/lib/supabase/${name}`)")),
      blocked(web('const load = (name) => import("@/lib/supabase/" + name)')),
      blocked(web('export { createClient } from "@/lib/supabase/client"')),
      blocked(web('export * from "@/lib/supabase/client"')),
      blocked(web('import { createBrowserClient } from "@supabase/ssr"')),
      blocked(web('import { createClient } from "@supabase/supabase-js"')),
      blocked(app("import { getMobileSupabaseClient } from '@/platform'")),
      blocked(app("import { getMobileSupabaseClient } from '@/platform/index.ts'")),
      blocked(app("import { getMobileSupabaseClient } from '@/platform/'")),
      blocked(web('import { createClient } from "@/lib/supabase/client/"')),
      blocked(app("import { getMobileClubSupabaseClient, getMobileSupabaseClient } from '@/platform/supabase'"), 2),
      blocked(app("import { getMobileSupabaseClient } from '../platform'")),
      blocked(appPlatform("import { getMobileSupabaseClient } from './supabase'")),
      blocked(appPlatform("import { getMobileSupabaseClient } from '.'")),
      blocked(app("import * as platform from '@/platform'")),
      blocked(shared("import { createSupabaseDataPort } from '@clube-do-jogo/data'")),
      blocked(shared("import { createSupabaseDataPort } from '@clube-do-jogo/data/port'")),
      blocked(shared("import { createClubScopedClient } from '@clube-do-jogo/data/club-scope'")),
      blocked(shared("import * as data from '@clube-do-jogo/data'")),
    ],
  });
});

test("every file on the allowlist builds a Supabase client", () => {
  const linter = new Linter({ cwd: ROOT });
  const config = {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { ...languageOptions, parserOptions: { ecmaFeatures: { jsx: true } } },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    plugins: { supabase: supabaseClientPlugin },
    rules: { "supabase/no-supabase-client": "error" },
  };
  const idle = Object.values(SUPABASE_CLIENT_ALLOWED).flat().flatMap((pattern) => {
    const files = globSync(pattern, { cwd: ROOT });
    if (!files.length) return [pattern];
    return files.filter((file) => !linter.verify(readFileSync(`${ROOT}${file}`, "utf8"), config, { filename: `${ROOT}${file}` }).some(({ ruleId }) => ruleId === "supabase/no-supabase-client"));
  });
  assert.deepEqual(idle, []);
});

const eslint = new ESLint({ cwd: ROOT });
const PROBES = {
  "apps/web": 'import { createClient } from "@/lib/supabase/client";\nexport const client = createClient;',
  "apps/mobile": "import { getMobileSupabaseClient } from '@/platform';\nexport const client = getMobileSupabaseClient;",
  "packages/client": "import { createClient } from '@supabase/supabase-js';\nexport const client = createClient;",
};

async function lines(filePath) {
  const probe = Object.entries(PROBES).find(([root]) => filePath.startsWith(root))[1];
  const [result] = await eslint.lintText(probe, { filePath });
  return result.messages.filter(({ ruleId }) => ruleId === "supabase/no-supabase-client").map(({ line }) => line);
}

test("web pages, components, hooks, libraries and route handlers, app screens and the shared client cannot build a Supabase client", async () => {
  for (const filePath of [
    "apps/web/src/app/c/[slug]/convites/page.tsx",
    "apps/web/src/components/app-provider.tsx",
    "apps/web/src/components/notes/use-game-notes.ts",
    "apps/web/src/hooks/use-game-search.ts",
    "apps/web/src/hooks/use-persistent-state.ts",
    "apps/web/src/lib/notes-sync.ts",
    "apps/web/src/lib/server-secret.ts",
    "apps/web/src/app/api/health/route.ts",
    "apps/mobile/src/areas/club-admin/InvitesPage.tsx",
    "apps/mobile/src/areas/games/notes/notes-sync.ts",
    "apps/mobile/src/boot/AppData.tsx",
    "packages/client/src/session.tsx",
  ]) {
    assert.deepEqual(await lines(filePath), [1], filePath);
  }
});

test("the port adapters, the legacy sign-in screens and the proxy keep theirs", async () => {
  for (const filePath of [
    "apps/web/src/lib/supabase/client.ts",
    "apps/web/src/lib/web-session.ts",
    "apps/web/src/lib/supabase/legacy-port.ts",
    "apps/web/src/components/password-auth-screen.tsx",
    "apps/web/src/proxy.ts",
    "apps/mobile/src/platform/supabase.ts",
    "apps/mobile/src/areas/auth/EntrarScreen.tsx",
    "apps/mobile/src/boot/mobile-auth.ts",
  ]) {
    assert.deepEqual(await lines(filePath), [], filePath);
  }
});
