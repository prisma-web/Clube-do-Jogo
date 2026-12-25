import { readdir } from "node:fs/promises";

const MIGRATIONS_DIR = new URL("../../supabase/migrations/", import.meta.url);

export const FACTS_SQL = `SELECT json_build_object(
  'prepared', to_regclass('private.deleted_accounts') IS NOT NULL AND to_regprocedure('private.assured_uid()') IS NOT NULL AND to_regnamespace('supabase_migrations') IS NULL,
  'frozen', to_regnamespace('cutover') IS NOT NULL,
  'history', to_regclass('app_migrations.history') IS NOT NULL)`;
export const MEMBERS_SQL = "SELECT EXISTS (SELECT 1 FROM public.profiles)";
export const VERSIONS_SQL = "SELECT version FROM app_migrations.history ORDER BY version";

export function wrongDatabase({ prepared, frozen, history }) {
  if (frozen) return "BACKUP_DB_URL aponta para o Supabase congelado no corte, não para o Neon clube-app.";
  if (!prepared) return "BACKUP_DB_URL não é o Neon clube-app preparado.";
  if (!history) return "O banco de BACKUP_DB_URL não tem app_migrations.history, que só o Neon clube-app vivo tem.";
  return null;
}

export function compareHistory(repo, recorded) {
  const inRepo = new Set(repo);
  const inDatabase = new Set(recorded);
  const pending = [...inRepo].filter((version) => !inDatabase.has(version)).sort();
  const unknown = [...inDatabase].filter((version) => !inRepo.has(version)).sort();
  return {
    newestInDatabase: [...inDatabase].sort().at(-1) ?? null,
    newestInRepo: [...inRepo].sort().at(-1) ?? null,
    recorded: inDatabase.size,
    pending,
    unknown,
    inStep: pending.length === 0 && unknown.length === 0,
  };
}

export async function repoVersions() {
  return (await readdir(MIGRATIONS_DIR)).flatMap((file) => /^(\d{14})_.*\.sql$/.exec(file)?.[1] ?? []);
}

export async function identifyDatabase(query) {
  const problem = wrongDatabase(JSON.parse(await query(FACTS_SQL)));
  if (problem) throw new Error(`${problem} Nada foi copiado.`);
  const recorded = (await query(VERSIONS_SQL)).split("\n").filter(Boolean);
  if (!recorded.length) throw new Error("app_migrations.history está vazio, então não prova que este é o Neon clube-app vivo. Nada foi copiado.");
  if ((await query(MEMBERS_SQL)) !== "t") throw new Error("O clube-app está sem nenhum perfil, então a cópia não serviria. Nada foi copiado.");
  return compareHistory(await repoVersions(), recorded);
}

export const CATALOG_FACTS_SQL = `SELECT json_build_object(
  'catalog', to_regclass('cgdb.published_games') IS NOT NULL AND to_regclass('cgdb.production_game_links') IS NOT NULL AND to_regrole('catalog_web') IS NOT NULL,
  'app', to_regnamespace('app_migrations') IS NOT NULL OR to_regclass('public.profiles') IS NOT NULL)`;
export const CATALOG_COUNTS_SQL = `SELECT json_build_object(
  'games', (SELECT count(*) FROM cgdb.published_games), 'links', (SELECT count(*) FROM cgdb.production_game_links))`;

export async function identifyCatalog(query) {
  const { catalog, app } = JSON.parse(await query(CATALOG_FACTS_SQL));
  if (app) throw new Error("CATALOG_BACKUP_DB_URL aponta para o banco do clube, não para o Neon clube-cgdb. Nada foi copiado.");
  if (!catalog) throw new Error("CATALOG_BACKUP_DB_URL não é o Neon clube-cgdb. Nada foi copiado.");
  const counts = JSON.parse(await query(CATALOG_COUNTS_SQL));
  if (!counts.games || !counts.links) throw new Error("O clube-cgdb está sem jogos publicados ou sem os vínculos com o clube. Nada foi copiado.");
  return { ...counts, inStep: true };
}
