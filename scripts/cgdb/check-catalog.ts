import { parseArgs } from "node:util";
import { catalog, catalogDatabase } from "../../apps/web/src/lib/catalog.ts";

const { values: args } = parseArgs({
  options: {
    game: { type: "string", multiple: true, default: [] },
    query: { type: "string", multiple: true, default: [] },
  },
});
if (!process.env.CATALOG_DATABASE_URL) throw new Error("Defina CATALOG_DATABASE_URL (a mesma conexão da Vercel).");
if (process.env.CATALOG_SOURCE) throw new Error("Remova CATALOG_SOURCE: a conferência usa o catálogo do banco, como em produção.");

const db = await catalogDatabase();
const failures: string[] = [];
const expect = (ok: unknown, message: string) => {
  if (!ok) failures.push(message);
};
try {
  const { rows: [who] } = await db.query(
    `SELECT current_user AS "user", session_user AS "login", current_setting('search_path') AS "searchPath",
            strict_word_similarity('portla', 'portal')::float AS trigram,
            has_table_privilege('cgdb.published_games', 'INSERT') AS "canWriteCatalog",
            has_table_privilege('cgdb.catalog_demand', 'INSERT') AS "canRequest",
            (SELECT bool_and(has_column_privilege('cgdb.production_game_links', name, 'SELECT'))
               FROM unnest(ARRAY['catalog_id', 'game_id', 'previous_game', 'reverted_at']) AS name) AS "canReadLinks",
            coalesce(has_table_privilege(to_regclass('public.profiles'), 'SELECT'), false) AS "canReadApp",
            (SELECT count(*)::int FROM published_games) AS published,
            (SELECT count(*)::int FROM published_games WHERE listed) AS listed`,
  );
  console.log(JSON.stringify(who));
  expect(who.trigram > 0.3, "strict_word_similarity não respondeu como esperado");
  expect(!who.canWriteCatalog, "o papel do app consegue escrever em published_games");
  expect(who.canRequest, "o papel do app não consegue registrar pedidos (catalog_demand)");
  expect(who.canReadLinks, "o papel do app não lê as ligações (production_game_links): no modo Cloudflare o catálogo sem conta responde 503");
  expect(!who.canReadApp, "o papel do app consegue ler public.profiles");
  expect(who.listed > 0, "nenhuma ficha listada");

  const popular = await catalog.search("", { limit: 24 });
  const rated = await catalog.search("", { limit: 5, sort: "rated" });
  const recent = await catalog.search("", { limit: 5, sort: "recent" });
  console.log(JSON.stringify({ discover: popular.length, rated: rated.length, recent: recent.length, first: popular[0]?.title }));
  expect(popular.length === 24, "Explorar (busca vazia) não trouxe 24 fichas");
  expect(popular.every((game) => game.image_url?.startsWith("https://")), "há capa sem URL https no Explorar");

  for (const query of args.query.length ? args.query : ["hades", "portla", "zelda breath"]) {
    const found = await catalog.search(query, { limit: 5 });
    console.log(JSON.stringify({ query, results: found.map((game) => game.title) }));
    expect(found.length > 0, `busca "${query}" sem resultado`);
  }
  for (const id of args.game) {
    const game = await catalog.get(id);
    console.log(JSON.stringify({ game: id, title: game?.title ?? null, cover: game?.image_url ?? null, screenshots: game?.screenshot_urls.length ?? 0 }));
    expect(game, `ficha ${id} não encontrada`);
  }
} finally {
  await db.end();
}
if (failures.length) {
  for (const failure of failures) console.error(`FALHOU: ${failure}`);
  process.exitCode = 1;
} else console.log("Catálogo conferido com a configuração do app.");
