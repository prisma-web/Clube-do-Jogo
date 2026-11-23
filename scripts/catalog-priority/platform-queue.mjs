import { readFile, writeFile, rename, mkdir, open, unlink, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { selection } from "./platform-selection.mjs";
import { identity } from "./rank.mjs";
import { admissibleIdentity } from "./identity-policy.mjs";
import { toStoredPath } from "../catalog-mvp/paths.mjs";

export const normalize = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "")
  .replaceAll("&", "and").replace(/[^a-z0-9]/gi, "").toLowerCase();

export function augmentIndex(index, catalog, evidence = []) {
  const result = structuredClone(index);
  const known = new Map(result.games.map((g) => [g.qid, g]));
  const existing = new Map(catalog.games.map((g) => [g.qid, g]));
  for (const proof of evidence.filter((p) => p.verified && admissibleIdentity(p))) {
    if (!/^Q\d+$/.test(proof.qid) || !proof.title || !proof.article || !proof.platforms?.length || !proof.source?.startsWith("https://en.wikipedia.org/wiki/")) throw new Error("invalid_identity_evidence");
    if (known.has(proof.qid)) continue;
    const row = { qid: proof.qid, id: existing.get(proof.qid)?.id || identity(proof.qid), title: proof.title,
      aliases: [], signals: { enwikiTitle: proof.article }, lane: "platform-foundation", rank: result.games.length + 1, priority: 0,
      identitySource: proof.source, identityCheckedAt: proof.checkedAt };
    known.set(row.qid, row); result.games.push(row);
  }
  if (result.games.length > 20_000) throw new Error("index_limit_exceeded");
  return result;
}

export function buildCoverage(index, catalog, shortlist = selection, evidence = []) {
  const names = new Map();
  for (const row of index.games) for (const title of [row.title, row.signals?.enwikiTitle, ...(row.aliases || [])].filter(Boolean)) {
    const key = normalize(title);
    const matches = names.get(key) || new Map();
    matches.set(row.qid, row); names.set(key, matches);
  }
  const existing = new Map(catalog.games.map((g) => [g.qid, g]));
  const verified = new Map(evidence.filter((p) => p.verified && admissibleIdentity(p)).map((p) => [p.requestedTitle, p.qid]));
  const rows = new Map(index.games.map((g) => [g.qid, g]));
  const platforms = shortlist.platforms.map((platform) => {
    const seen = new Set();
    const entries = platform.titles.filter((title) => {
      const key = normalize(title); if (seen.has(key)) return false; seen.add(key); return true;
    }).map((title) => {
      const proven = rows.get(verified.get(title));
      const matches = proven ? [proven] : [...(names.get(normalize(title))?.values() || [])];
      if (matches.length !== 1) return { title, status: matches.length ? "ambiguous" : "unresolved", candidates: matches.map((r) => ({ qid: r.qid, title: r.title })) };
      const row = matches[0], game = existing.get(row.qid);
      return { title, qid: row.qid, id: game?.id || row.id,
        status: game?.readiness === "ready" ? "ready" : game ? "admitted" : "index-only" };
    });
    return { id: platform.id, name: platform.name, sources: platform.sources, entries };
  });
  const ordered = [], seen = new Set();
  for (let i = 0; i < Math.max(...platforms.map((p) => p.entries.length)); i++) {
    for (const platform of platforms) {
      const entry = platform.entries[i];
      if (!entry?.qid || seen.has(entry.qid)) continue;
      seen.add(entry.qid); ordered.push(entry.qid);
    }
  }
  return { schema: 1, version: shortlist.version, method: shortlist.method,
    platforms, ordered, totals: {
      platformEntries: platforms.reduce((n, p) => n + p.entries.length, 0),
      uniqueResolved: ordered.length,
      uniqueReady: ordered.filter((qid) => existing.get(qid)?.readiness === "ready").length,
      alreadyAdmitted: ordered.filter((qid) => existing.has(qid)).length,
      newIdentities: ordered.filter((qid) => !existing.has(qid)).length,
      pendingEntries: platforms.reduce((n, p) => n + p.entries.filter((e) => !e.qid).length, 0),
    } };
}

export function applyCoverage(index, catalog, coverage) {
  const nextIndex = structuredClone(index), nextCatalog = structuredClone(catalog);
  const byQid = new Map(nextIndex.games.map((g) => [g.qid, g]));
  const existing = new Map(nextCatalog.games.map((g) => [g.qid, g]));
  const jobs = new Map(nextCatalog.jobs.map((j) => [j.id, j]));
  const usedIds = new Set(nextCatalog.games.map((g) => g.id));
  const selected = new Set(coverage.ordered);
  // Stable round-robin frontier; no loss of the original 10k pool.
  nextIndex.games = [...coverage.ordered.map((qid) => byQid.get(qid)), ...nextIndex.games.filter((g) => !selected.has(g.qid))];
  nextIndex.games.forEach((row, i) => {
    row.previousRank ??= row.rank; row.previousPriority ??= row.priority;
    row.rank = i + 1; row.priority = nextIndex.games.length - i;
    if (selected.has(row.qid)) row.platformCoverage = coverage.platforms.filter((p) => p.entries.some((e) => e.qid === row.qid)).map((p) => p.id);
  });
  for (const [position, qid] of coverage.ordered.entries()) {
    const row = byQid.get(qid);
    if (!row || !/^Q\d+$/.test(qid) || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(row.id)) throw new Error(`invalid_identity:${qid}`);
    const priority = 20_000 - position;
    let game = existing.get(qid);
    if (!game) {
      if (usedIds.has(row.id)) throw new Error(`identity_collision:${row.id}`);
      game = { id: row.id, qid, title: row.title, priority, aliases: row.aliases || [],
        description: "", platforms: [], genres: [], release_year: null, duration_hours: null,
        average_rating: null, image_url: null, screenshot_urls: [], trailer_url: null,
        revision: 1, releases: [], issues: [], readiness: "collected",
        provenance: { wikidata: `https://www.wikidata.org/wiki/${qid}`,
          prioritySignals: row.signals || {}, releaseYear: "Ainda não determinado", platformCoverage: coverage.version } };
      nextCatalog.games.push(game); existing.set(qid, game); usedIds.add(game.id);
      const job = { id: game.id, priority, status: "queued", attempts: 0, nextAttemptAt: null };
      nextCatalog.jobs.push(job); jobs.set(game.id, job);
    } else {
      const job = jobs.get(game.id);
      if (!job) throw new Error(`missing_job:${game.id}`);
      // Never modify a populated card or its refinement/refresh status merely to change acquisition order.
      if (["queued", "retry"].includes(job.status) && game.readiness !== "ready") {
        game.priority = priority; job.priority = priority;
      }
    }
  }
  nextIndex.platformCoverage = { version: coverage.version, method: coverage.method };
  nextCatalog.stats = { ...nextCatalog.stats, total: nextCatalog.games.length,
    ready: nextCatalog.games.filter((g) => g.readiness === "ready").length,
    review: nextCatalog.games.filter((g) => g.readiness === "review").length,
    collected: nextCatalog.games.filter((g) => g.readiness === "collected").length };
  return { index: nextIndex, catalog: nextCatalog };
}

async function atomic(path, data) {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data)); await rename(tmp, path);
}
export function coverageMarkdown(report, applied = false) {
  const rows = report.platforms.map((p) => `| ${p.name} | ${p.entries.length} | ${p.entries.filter((e) => e.status === "ready").length} | ${p.entries.filter((e) => e.status === "admitted").length} | ${p.entries.filter((e) => e.status === "index-only").length} | ${p.entries.filter((e) => !e.qid).length} |`);
  const pending = report.platforms.flatMap((p) => p.entries.filter((e) => !e.qid).map((e) => `- ${p.name}: ${e.title} (${e.status}).`));
  return `# Cobertura histórica por plataforma — 04/10/2026\n\nSeleção editorial de ${report.totals.platformEntries} referências em 24 grupos; ${report.totals.uniqueResolved} identidades únicas resolvidas, das quais ${report.totals.uniqueReady} já tinham ficha ready. ${applied ? `${report.totals.newIdentities} identidades novas foram admitidas na fila LOCAL; nenhum jogo foi coletado nesta operação.` : "Simulação, sem admissão de identidades."} Há ${report.totals.pendingEntries} referências ainda pendentes de identidade. Não é um censo de todos os jogos Nintendo nem uma lista universal de mais vendidos.\n\n<details><summary>Método, limites e segurança</summary>\n\n- Fontes de vendas fornecem âncoras comerciais; a curadoria adiciona diversidade de gêneros, franquias e jogos de culto. A ordem interna é editorial, não representa uma posição factual em vendas. Não copiamos números de vendas nem atribuímos a cada título uma popularidade medida.\n- A seleção abrange lançamentos próprios de cada plataforma e ports relevantes; não usa retrocompatibilidade como prova de lançamento. No Switch 2 inclui jogos anunciados, sem presumir que todos já lançaram; o coletor determinará a situação de lançamento.\n- PC cobre 1995–2005, um período de onze anos e vários gêneros, justificando mais referências que um console. Não incluímos SimCity 2000, cujo lançamento original é de 1993.\n- Cruzamento exato de título/sitelink/alias no índice, sem aproximação que una remakes. Lacunas consultadas pela API Wikipedia em lotes de até 40; QID, redirects, classes P31 e presença de P400 registrados em platform-identities.json. Séries e franquias são rejeitadas mesmo se tiverem P400. Algumas entidades, como pares Pokémon, representam edições publicadas em conjunto.\n- A presença de P400 é uma defesa de identidade, não uma validação completa de cada plataforma. A associação à plataforma nesta seleção é editorial e permanece sujeita à correção do catálogo.\n- A API retornou 429 uma vez: execução interrompida, checkpoint preservado, retomada depois do Retry-After com intervalo aumentado para 3,5 s. O resolvedor não baixou mídia, não usou API paga nem executou Refino LLM ou atualizações de fichas.\n- A fila alterna plataformas round-robin e deduplica por QID. Preserva todas as 2.000 identidades anteriores, payloads ready, jobs concluídos e dados sociais. As novas identidades ficam vazias e queued; só a coleta futura as poderá tornar ready.\n- Há backup de catalog.json e priority-index.json sob .local/catalog-mvp/platform-coverage-backups. Atualizações atômicas por arquivo e worker.lock; uma reexecução é idempotente. O índice original de 10.000 permanece integralmente presente, acrescido das identidades resolvidas ausentes.\n- Coleta e Refino LLM permanecem parados por pedido do usuário; esta fila não os inicia.\n\n</details>\n\n<details><summary>Contagens por plataforma no momento da admissão</summary>\n\nUm jogo multiplataforma aparece em várias linhas. “Já admitido” significa existente mas não ready; “Novo” significa admitido agora, ainda sem conteúdo. Não somar linhas para obter jogos únicos.\n\n| Plataforma | Seleção | Ready | Já admitido | Novo | Pendente |\n|---|---:|---:|---:|---:|---:|\n${rows.join("\n")}\n\n</details>\n\n<details><summary>Identidades ainda pendentes — não admitidas por aproximação</summary>\n\n${pending.join("\n") || "Nenhuma."}\n\n</details>\n\n<details><summary>Lista completa, estado e fontes de orientação</summary>\n\n${report.platforms.map((p) => `### ${p.name}\n\nFontes de orientação: ${p.sources.map((url, i) => `[${i + 1}](${url})`).join(", ")}. A seleção é editorial; nem todo título abaixo está em cada fonte.\n\n${p.entries.map((e) => `- ${e.title} — ${e.qid ? `[${e.qid}](https://www.wikidata.org/wiki/${e.qid}), ${e.status === "ready" ? "ready" : e.status === "admitted" ? "já admitido, não ready" : applied ? "admitido agora, queued" : "a admitir"}` : `identidade ${e.status}`}.`).join("\n")}`).join("\n\n")}\n\n</details>\n`;
}
async function main() {
  const dir = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
  const execute = process.argv.includes("--execute");
  let lock;
  try {
    if (execute) {
      lock = await open(resolve(dir, "worker.lock"), "wx");
      await lock.writeFile(String(process.pid));
    }
    const previousIndex = JSON.parse(await readFile(resolve(dir, "priority-index.json"), "utf8"));
    const catalog = JSON.parse(await readFile(resolve(dir, "catalog.json"), "utf8"));
    const proof = await readFile(new URL("./platform-identities.json", import.meta.url), "utf8").then(JSON.parse).catch((e) => { if (e.code === "ENOENT") return { entries: [] }; throw e; });
    if (proof.version && proof.version !== selection.version) throw new Error("identity_evidence_version_mismatch");
    const index = augmentIndex(previousIndex, catalog, proof.entries);
    const report = buildCoverage(index, catalog, selection, proof.entries);
    if (execute) {
      const result = applyCoverage(index, catalog, report);
      const backup = resolve(dir, "platform-coverage-backups", `${selection.version}-${Date.now()}`);
      await mkdir(backup, { recursive: true });
      await copyFile(resolve(dir, "catalog.json"), resolve(backup, "catalog.json"));
      await copyFile(resolve(dir, "priority-index.json"), resolve(backup, "priority-index.json"));
      // Each write is atomic; repeating after interruption repairs cross-file ordering idempotently.
      await atomic(resolve(dir, "priority-index.json"), result.index);
      await atomic(resolve(dir, "catalog.json"), result.catalog);
      await atomic(resolve(dir, "platform-coverage.json"), { ...report, appliedAt: new Date().toISOString(), backup: toStoredPath(backup, dir) });
    }
    if (process.argv.includes("--write-doc")) {
      await mkdir(resolve("docs"), { recursive: true });
      await writeFile(resolve("docs/catalog-platform-coverage.md"), coverageMarkdown(report, execute));
    }
    console.log(JSON.stringify({ execute, ...report.totals, platforms: report.platforms.map((p) => ({
      platform: p.name, total: p.entries.length, ready: p.entries.filter((e) => e.status === "ready").length,
      admitted: p.entries.filter((e) => e.status === "admitted").length,
      add: p.entries.filter((e) => e.status === "index-only").length,
      pending: p.entries.filter((e) => !e.qid).length,
    })), ...(process.argv.includes("--summary") ? {} : { pending: report.platforms.flatMap((p) => p.entries.filter((e) => !e.qid).map((e) => ({ platform: p.id, ...e }))) }) }, null, 2));
  } finally {
    if (lock) { await lock.close(); await unlink(resolve(dir, "worker.lock")); }
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();
