#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pg from "pg";
import { mediaPrivateConfig } from "../../apps/web/src/lib/media-config.ts";
import { createMediaS3Client } from "../../apps/web/src/lib/media-s3.ts";
import { moveNoteImages } from "./note-images.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    "confirm-apps-updated": { type: "boolean", default: false },
    local: { type: "boolean", default: false },
    batch: { type: "string", default: "25" },
    help: { type: "boolean", default: false },
  },
});

const APP_WARNING = `Atenção: o app 3.8.1 (APK instalado) não conhece image_key. Depois de mover, ele some com as notas só de imagem
e mostra as outras sem a imagem. Só rode --execute (e só ligue MEDIA_PRIVATE_BUCKET na Vercel) quando os membros
ativos já tiverem atualizado para a primeira versão do app depois da 3.8.1, a que lê image_key. O backup diário não
depende disso. Ordem completa: docs/deploy-runbook.md, "Imagens de anotação no R2".`;

if (args.help) {
  console.log(`Uso: npm run media:migrate-notes [-- --execute --confirm-apps-updated] [--local] [--batch 25]

Sem --execute, só simula: conta e soma as imagens que seriam movidas, sem enviar nem alterar nada.
--execute envia cada data URL ao bucket privado e grava image_key no lugar dela; exige
--confirm-apps-updated.

${APP_WARNING}`);
  process.exit(0);
}
console.error(APP_WARNING);
if (args.execute && !args["confirm-apps-updated"] && !args.local) {
  console.error("\nRecusado: --execute precisa de --confirm-apps-updated, a confirmação de que os apps já leem image_key.");
  process.exit(2);
}

let env = process.env;
let databaseUrl = env.NOTE_IMAGES_DB_URL || env.SUPABASE_DB_URL;
if (args.local) {
  process.chdir(root);
  const { ensureLocalBucket, localMediaEnv } = await import("../../infra/media/local-storage.mjs");
  env = { ...localMediaEnv("clubedojogo-public"), MEDIA_PRIVATE_BUCKET: "clubedojogo-private" };
  databaseUrl = "postgresql://postgres:postgres@127.0.0.1:54382/postgres";
  await ensureLocalBucket(env.MEDIA_PRIVATE_BUCKET, { public: false });
}
const config = mediaPrivateConfig(env);
const missing = !config ? "Configure MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET e as chaves (ou use --local)." : !databaseUrl ? "Defina NOTE_IMAGES_DB_URL ou SUPABASE_DB_URL (ou use --local)." : null;
if (missing) {
  console.error(`\n${missing}`);
  process.exit(1);
}

const db = new pg.Client({ connectionString: databaseUrl });
await db.connect();
try {
  const report = await moveNoteImages(db, createMediaS3Client(config), {
    execute: args.execute,
    batch: Math.max(1, Math.min(200, Number(args.batch) || 25)),
  });
  console.log(JSON.stringify({ bucket: config.bucket, ...report }, null, 2));
  if (!args.execute) console.error("Simulação: nada foi enviado nem alterado. Para mover: --execute --confirm-apps-updated, só depois de os apps atualizarem.");
} finally {
  await db.end();
}
