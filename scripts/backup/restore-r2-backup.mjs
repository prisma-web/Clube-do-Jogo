#!/usr/bin/env node
import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { accessSummary, foreignObjects, missingRoles, parseAccess, planAccess, planMissingRoles, rolesWithoutLogin } from "./access.mjs";
import { decryptFile } from "./backup-crypto.mjs";
import { serverAddress } from "./pg-auth.mjs";
import { pgTools } from "./pg-tools.mjs";
import { accessKey, BACKUPS, latestBackup } from "./retention.mjs";
import { inWorkDir, privateStore, requireSettings, runMain } from "./store-backup.mjs";

const { values: args } = parseArgs({
  options: {
    source: { type: "string", default: "app" },
    key: { type: "string" },
    latest: { type: "boolean", default: false },
    file: { type: "string" },
    out: { type: "string" },
    list: { type: "boolean", default: false },
    "access-from": { type: "string" },
    "access-only": { type: "boolean", default: false },
    apply: { type: "boolean", default: false },
    "change-roles": { type: "boolean", default: false },
    "accept-differences": { type: "boolean", default: false },
  },
});

const runnable = (changes) => changes.flatMap(({ sql }) => (sql ? [sql] : []));
const show = (title, changes) => {
  if (changes.length) console.error([title, ...changes.map(({ label }) => `  - ${label}`)].join("\n"));
};

async function prepareTarget(pg, wanted) {
  const current = await pg.access();
  if (!current.connectedAsOwner) throw new Error("Conecte como o dono do banco de destino.");
  const [first] = foreignObjects(current);
  if (first) throw new Error(`O banco de destino não está vazio (tem ${first.kind} ${first.name}). Nada foi mudado: crie um banco novo e vazio.`);
  if (!wanted) return [];
  const created = missingRoles(wanted, current);
  await pg.changeAccess(runnable(planMissingRoles(wanted, current)), { commit: true });
  if (created.length) console.error(`Papéis criados: ${created.join(", ")}`);
  return created;
}

async function restoreAccess(pg, wanted, created) {
  const target = await pg.access();
  if (!target.connectedAsOwner) throw new Error("Conecte como o dono do banco de destino.");
  const missing = missingRoles(wanted, target);
  if (missing.length && !args["change-roles"]) throw new Error(`Faltam papéis neste servidor: ${missing.join(", ")}. Nenhuma permissão foi mudada. Para criá-los, use --change-roles.`);
  const plan = planAccess(wanted, target);
  const allowed = ({ serverRoles }) => !serverRoles || args["change-roles"] || serverRoles.some((name) => created.includes(name));
  const statements = runnable(plan.filter(allowed));
  const left = planAccess(wanted, await pg.changeAccess(statements, { commit: false }));
  const [platform, blocking] = [left.filter((change) => change.platform), left.filter((change) => !change.platform)];
  if (args["access-only"] && !args.apply) {
    show(`O que mudaria no banco ${target.databaseName} em ${serverAddress(process.env.RESTORE_DB_URL)}:`, plan.filter((change) => change.sql && allowed(change)));
  }
  show("Diferenças em objetos e papéis da plataforma, que este script não muda:", platform);
  show("Diferenças que sobraram:", blocking);
  if (!args["change-roles"] && blocking.some(({ serverRoles }) => serverRoles)) console.error("Papéis que já existiam valem para todos os bancos deste servidor. Para mudá-los também, use --change-roles.");
  if (args["access-only"] && !args.apply) {
    console.error("Nada foi mudado. Confira se este é o banco certo e repita com --apply.");
    return;
  }
  if (blocking.length && !args["accept-differences"]) throw new Error("As permissões não ficariam iguais às da cópia, então nenhuma foi mudada. Corrija, ou aceite a lista com --accept-differences.");
  const current = await pg.changeAccess(statements, { commit: true });
  console.error(`Permissões refeitas (${statements.length} mudanças) e conferidas: ${JSON.stringify(accessSummary(current))}, ${blocking.length} diferenças aceitas.`);
  const passwords = rolesWithoutLogin(wanted, current);
  if (passwords.length) console.error(`Sem login até você definir a senha (ALTER ROLE … LOGIN PASSWORD …): ${passwords.join(", ")}`);
}

async function main() {
  const backups = BACKUPS[args.source];
  if (!backups) throw new Error(`--source é um destes: ${Object.keys(BACKUPS).join(", ")}.`);
  const store = args.list || args.latest || args.key || args["access-from"] ? privateStore() : null;
  if (args.list) {
    for (const object of await store.list(backups.prefix)) console.log(`${object.key}\t${object.size}`);
    return;
  }
  requireSettings("BACKUP_ENCRYPTION_KEY");
  if (!args.file && !args.key && !args.latest) throw new Error("Use --file <arquivo.enc>, --key <chave> ou --latest.");
  const databaseUrl = process.env.RESTORE_DB_URL;
  if (args.source === "ops" && !args.out) throw new Error("Use --out ops.sql e carregue o arquivo com o wrangler (docs/deploy-runbook.md).");
  await inWorkDir("restore", async (work) => {
    const secret = process.env.BACKUP_ENCRYPTION_KEY;
    const keys = store ? (await store.list(backups.prefix)).map((object) => object.key) : [];
    const key = args.file ? null : args.key || latestBackup(backups, keys);
    if (!args.file && !key) throw new Error("Nenhum backup encontrado.");

    async function open(source, sealed, out) {
      if (source) {
        console.error(`Baixando ${source}`);
        await store.getFile(source, sealed);
      }
      await decryptFile(sealed, out, secret);
    }

    async function openAccess() {
      const out = join(work, "access.json");
      const from = args["access-from"] ?? (key && keys.includes(accessKey(key)) ? accessKey(key) : null);
      if (from) await open(from, join(work, "access.json.enc"), out);
      else {
        const sibling = args.file && accessKey(resolve(args.file));
        if (!sibling || sibling === resolve(args.file) || !(await stat(sibling).catch(() => null))) return null;
        await open(null, sibling, out);
      }
      return parseAccess(await readFile(out, "utf8"));
    }

    const wanted = databaseUrl ? await openAccess() : null;
    if (args["access-only"] && !(databaseUrl && wanted)) throw new Error("--access-only precisa de RESTORE_DB_URL e de um retrato das permissões (o do backup, ou --access-from <chave>).");
    const pg = databaseUrl ? pgTools(databaseUrl) : null;
    const created = pg && !args["access-only"] ? await prepareTarget(pg, wanted) : [];
    if (!args["access-only"]) {
      const out = args.out ? resolve(args.out) : join(work, "clube.dump");
      await open(key, args.file ? resolve(args.file) : join(work, "backup.enc"), out);
      console.error(`Backup conferido e decifrado em ${out}`);
      if (pg) {
        await pg.restore(out);
        console.error("pg_restore concluído.");
      } else if (!args.out) console.error("Sem RESTORE_DB_URL nem --out: nada a restaurar.");
    }
    if (wanted) await restoreAccess(pg, wanted, created);
    else if (pg) console.error("ATENÇÃO: este backup não traz o retrato das permissões. O site não funciona neste banco até você rodar --access-only --access-from <chave .access.json.enc> --apply.");
  });
}

runMain("Restauração falhou", main);
