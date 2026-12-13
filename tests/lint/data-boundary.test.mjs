import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint, RuleTester } from "eslint";
import { dataBoundaryPlugin } from "../../eslint/data-boundary.mjs";

const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: "module" } });
const options = [{ where: "web UI", remedy: "Use DataPort." }];
const bypass = (code) => ({ code, options, errors: 1 });

test("the data boundary catches direct Supabase calls and lets typed arrays through", () => {
  ruleTester.run("no-direct-access", dataBoundaryPlugin.rules["no-direct-access"], {
    valid: [
      { code: "Array.from(rows)", options },
      { code: "Array.from({ length: 3 }, (_, index) => index)", options },
      { code: "Uint8Array.from(bytes)", options },
      { code: "Buffer.from('texto')", options },
      { code: "self.crypto.Uint8Array.from(bytes)", options },
      { code: "supabase.storage.from('avatars').upload(path, file)", options },
      { code: "supabase['storage'].from('bucket')", options },
      { code: "const storage = supabase.storage; storage.from('bucket')", options },
      { code: "const { storage } = supabase; storage.from('bucket')", options },
      { code: "function first(supabase) { const value = supabase; return value } function second(value) { const { from, to } = value; return [from, to] }", options },
      { code: "readScopedCycles(port.database)", options },
      { code: "port.realtime.watch(bindings, listener)", options },
      { code: "new Set(ids)", options },
      { code: "const { from, to } = range", options },
      { code: "const { from, to } = viewport", options },
      { code: "const { from, to } = report", options },
      { code: "const { rpc } = props", options },
      { code: "const { channel } = report", options },
    ],
    invalid: [
      bypass("supabase.from('profiles').select('id')"),
      bypass("supabase?.from('profiles').select('id')"),
      bypass("supabase['from']('profiles')"),
      bypass("supabase[`from`](table)"),
      bypass("supabase.from.bind(supabase)('profiles')"),
      bypass("port.database.from(table)"),
      bypass("createClient().from('profiles')"),
      bypass("client.from(table)"),
      bypass("database.from(`club_cycles`)"),
      bypass("const { from } = supabase"),
      bypass("const { from: read } = port.database"),
      bypass("const { from } = port['database']"),
      bypass("const { ['from']: read } = createClient()"),
      bypass("async function load() { const { from } = await createClient(); return from; }"),
      bypass("const { from } = useApp().supabase()"),
      bypass("const { database: { from } } = port"),
      bypass("({ from } = supabase)"),
      bypass("const sb = supabase; const { from } = sb;"),
      bypass("let sb = supabase.storage; sb = supabase; sb.from('profiles');"),
      bypass("let sb = supabase.storage; sb = supabase; const { from } = sb;"),
      bypass("const { storage: sb = supabase } = {}; sb.from('profiles');"),
      bypass("const fn = supabase.from;"),
      bypass("supabase.rpc('foo', { id })"),
      bypass("supabase['rpc']('foo')"),
      bypass("supabase[`rpc`]('foo')"),
      bypass("supabase.rpc.call(supabase, 'foo')"),
      bypass("const { rpc } = supabase"),
      bypass("createClient(clubId).rpc('scoped_cycle_redo')"),
      bypass("untypedClient(supabase).rpc(name, args)"),
      bypass("supabase.channel('bar')"),
      bypass("supabase['channel']('bar')"),
      bypass("supabase[`channel`]('bar')"),
      bypass("const { channel } = supabase"),
      bypass("const { channel } = supabase['realtime']"),
      bypass("const { realtime: { channel } } = supabase"),
      bypass("supabase.realtime.channel('bar').subscribe()"),
    ],
  });
});

const eslint = new ESLint({ cwd: new URL("../..", import.meta.url).pathname });
const DIRECT_CALLS = [
  "export function load(supabase: any, port: any, viewport: any, report: any, props: any) {",
  "  supabase.from('profiles');",
  "  supabase.rpc('foo');",
  "  supabase.channel('bar');",
  "  supabase.from!('profiles');",
  "  supabase.rpc!('foo');",
  "  supabase.channel!('bar');",
  "  const { from } = (supabase as any)!;",
  "  const { from: a, to: b } = viewport;",
  "  const { from: c, to: d } = report;",
  "  const { rpc: r } = props;",
  "  const { channel: ch } = report;",
  "  supabase['storage'].from('bucket');",
  "  return [Array.from(Uint8Array.from([1])), from, a, b, c, d, r, ch, port];",
  "}",
].join("\n");

async function boundaryErrors(filePath) {
  const [result] = await eslint.lintText(DIRECT_CALLS, { filePath });
  return result.messages.filter((message) => message.ruleId === "data/no-direct-access").map((message) => message.line);
}

test("the repository config applies the boundary to UI, hooks and app screens", async () => {
  for (const filePath of [
    "apps/web/src/components/data-boundary-probe.ts",
    "apps/web/src/hooks/data-boundary-probe.ts",
    "apps/web/src/app/data-boundary-probe.ts",
    "apps/mobile/src/areas/data-boundary-probe.ts",
    "apps/mobile/src/components/data-boundary-probe.ts",
    "apps/mobile/src/state/data-boundary-probe.ts",
    "apps/mobile/src/app/data-boundary-probe.ts",
    "packages/client/src/data-boundary-probe.ts",
  ]) {
    assert.deepEqual(await boundaryErrors(filePath), [2, 3, 4, 5, 6, 7, 8], filePath);
  }
});

test("server routes and the data layer keep their Supabase access", async () => {
  for (const filePath of [
    "apps/web/src/app/api/data-boundary-probe/route.ts",
    "apps/web/src/lib/data-boundary-probe.ts",
    "packages/data/src/data-boundary-probe.ts",
  ]) {
    assert.deepEqual(await boundaryErrors(filePath), [], filePath);
  }
});
