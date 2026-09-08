// Generates a self-contained, local comparison site from the reproducible pilot artifacts.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { basename, resolve } from "node:path";

const exec = promisify(execFile);
const target = resolve(".local/media-comparison");
await mkdir(target, { recursive: true });
const generic = JSON.parse(
  await readFile(".local/media-probe/results.json", "utf8"),
).results;
const refined = JSON.parse(
  await readFile(".local/media-probe-refined/results.json", "utf8"),
).results;
const commons = JSON.parse(
  await readFile(".local/commons-pilot/results.json", "utf8"),
).results;
const escape = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

async function compact(path) {
  const original = await readFile(path);
  const { stdout } = await exec(
    "magick",
    [
      "-limit",
      "memory",
      "64MiB",
      "-limit",
      "map",
      "128MiB",
      path,
      "-resize",
      "960x960>",
      "-quality",
      "82",
      "webp:-",
    ],
    { encoding: "buffer", maxBuffer: 2_000_000, timeout: 15_000 },
  );
  const bytes = stdout.length < original.length ? stdout : original;
  const mime =
    bytes === stdout
      ? "image/webp"
      : path.endsWith(".png")
        ? "image/png"
        : path.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";
  return {
    src: `data:${mime};base64,${bytes.toString("base64")}`,
    originalBytes: original.length,
    previewBytes: bytes.length,
  };
}

async function remoteCompact(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "ClubeDoJogoMediaComparison/0.1 (local research)",
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 2_000_000) throw new Error("image_exceeds_2MB");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const temp = resolve("/tmp", `catalog-comparison-${crypto.randomUUID()}`);
  await writeFile(temp, bytes);
  return compact(temp);
}

function shell(title, active, body) {
  const links = [
    ["index.html", "Resumo"],
    ["generic.html", "V1 · genérica"],
    ["refined.html", "V2 · refinada"],
    ["commons.html", "V3 · Commons"],
    ["permissive.html", "V4 · hipótese permissiva"],
  ];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>
  :root{color-scheme:dark;--bg:#111418;--surface:#1a1e24;--line:#343a43;--text:#f2f4f7;--muted:#aeb6c2;--accent:#79d5c2;--warn:#f3c878}*{box-sizing:border-box}html{scrollbar-gutter:stable}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,sans-serif}a{color:var(--accent)}a:focus-visible{outline:3px solid #fff;outline-offset:3px}header{border-bottom:1px solid var(--line);background:#15191e;position:sticky;top:0;z-index:2}.bar,main{max-width:1240px;margin:auto;padding:18px 24px}.bar{display:flex;gap:24px;align-items:center}.brand{font-weight:750;white-space:nowrap}.tabs{display:flex;gap:4px;overflow-x:auto;padding:4px}.tabs a{color:var(--muted);text-decoration:none;padding:9px 12px;border-radius:6px;white-space:nowrap}.tabs a[aria-current=page]{background:#283039;color:var(--text)}h1{font-size:clamp(1.65rem,4vw,2.35rem);line-height:1.15;margin:22px 0 8px}h2{font-size:1.25rem;margin:0}.lede,.meta,.empty{color:var(--muted)}.notice{border-left:4px solid var(--warn);padding:12px 16px;background:#201d18;margin:24px 0}.game{padding:24px 0;border-top:1px solid var(--line)}.game-head{display:flex;justify-content:space-between;gap:16px;align-items:baseline;margin-bottom:14px}.gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.media{min-width:0}.frame{aspect-ratio:16/9;background:#222831;border:1px solid var(--line);display:grid;place-items:center;overflow:hidden}.frame.cover{aspect-ratio:3/4}.frame img{width:100%;height:100%;object-fit:contain}.caption{margin-top:7px;color:var(--muted);overflow-wrap:anywhere}.caption strong{color:var(--text)}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line);margin:26px 0}.stat{background:var(--surface);padding:16px}.stat b{display:block;font-size:1.4rem;font-variant-numeric:tabular-nums}@media(max-width:760px){.bar{display:block}.tabs{margin:10px -4px 0}.gallery{grid-template-columns:1fr}.stats{grid-template-columns:1fr 1fr}.game-head{display:block}.bar,main{padding-left:16px;padding-right:16px}header{position:static}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
  </style></head><body><header><div class="bar"><div class="brand">Piloto de mídia</div><nav class="tabs" aria-label="Versões">${links.map(([href, label]) => `<a href="${href}"${href === active ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav></div></header><main>${body}</main></body></html>`;
}

async function localCards(row, folder, max = 4) {
  const media = [];
  for (const image of row.images.filter((i) => i.local).slice(0, max)) {
    const packed = await compact(resolve(folder, image.local));
    media.push({
      ...image,
      ...packed,
      title: image.role,
      sourceUrl: image.source,
    });
  }
  return media;
}

async function commonsCards(row) {
  const selected = [
    row.selection.selected || row.selection.cover,
    ...(row.selection.gallery || []),
  ].filter(Boolean);
  const media = [];
  for (const image of selected) {
    try {
      media.push({
        ...image,
        ...(await remoteCompact(image.previewUrl)),
        title: image.title,
      });
    } catch (error) {
      media.push({ ...image, title: image.title, error: String(error) });
    }
  }
  return media;
}

function renderGames(title, lede, rows, notice) {
  return `<h1>${escape(title)}</h1><p class="lede">${escape(lede)}</p>${notice ? `<div class="notice">${escape(notice)}</div>` : ""}${rows.map(({ name, media, note }) => `<section class="game"><div class="game-head"><h2>${escape(name)}</h2><span class="meta">${media.length} ${media.length === 1 ? "imagem" : "imagens"}</span></div>${media.length ? `<div class="gallery">${media.map((m) => `<article class="media"><div class="frame${/cover/.test(m.role || "") ? " cover" : ""}">${m.src ? `<img src="${m.src}" alt="${escape(m.title || `Imagem de ${name}`)}">` : '<span class="empty">Prévia indisponível</span>'}</div><div class="caption"><strong>${escape(m.title || m.role)}</strong><br>${escape(m.license || "direitos não esclarecidos")}${m.originalBytes ? ` · ${Math.round(m.previewBytes / 1024)} KB` : ""}${m.sourceUrl ? ` · <a href="${escape(m.sourceUrl)}">fonte</a>` : ""}${m.error ? `<br>${escape(m.error)}` : ""}</div></article>`).join("")}</div>` : `<p class="empty">${escape(note || "Nenhuma imagem selecionada nesta versão.")}</p>`}</section>`).join("")}`;
}

const v1 = [];
for (const row of generic)
  v1.push({
    name: row.name,
    media: await localCards(row, ".local/media-probe"),
  });
const v2 = [];
for (const row of refined)
  v2.push({
    name: row.name,
    media: await localCards(row, ".local/media-probe-refined"),
  });
const v3 = [];
for (const row of commons)
  v3.push({
    name: row.identity.title,
    media: await commonsCards(row),
    note: row.truncated
      ? "Busca limitada; nenhum conjunto passou pela seleção."
      : undefined,
  });

// Product hypothesis requested by the user: Commons first, then prior official-page candidates;
// known explicit non-commercial/reproduction restrictions remain excluded.
const explicitlyRestricted = new Set(["Q59756366", "Q193581", "Q49740"]);
const v4 = [];
for (const base of generic) {
  const common = commons.find((r) => r.identity.id === base.id);
  let media = common ? await commonsCards(common) : [];
  if (media.length < 4 && !explicitlyRestricted.has(base.id)) {
    const fallback = await localCards(
      base,
      ".local/media-probe",
      4 - media.length,
    );
    media = [...media, ...fallback];
  }
  v4.push({
    name: base.name,
    media,
    note: explicitlyRestricted.has(base.id)
      ? "Fallback externo excluído por restrição explícita já identificada."
      : "Nenhum candidato disponível nas fontes já coletadas.",
  });
}

await writeFile(
  resolve(target, "generic.html"),
  shell(
    "V1 · coleta genérica",
    "generic.html",
    renderGames(
      "V1 · coleta genérica",
      "Primeira extração de Wikidata e páginas oficiais. Inclui ruído para mostrar o comportamento bruto.",
      v1,
    ),
  ),
);
await writeFile(
  resolve(target, "refined.html"),
  shell(
    "V2 · seleção refinada",
    "refined.html",
    renderGames(
      "V2 · seleção refinada",
      "Adaptadores para quatro jogos, deduplicação e melhor reconhecimento de screenshots.",
      v2,
    ),
  ),
);
await writeFile(
  resolve(target, "commons.html"),
  shell(
    "V3 · Commons-first",
    "commons.html",
    renderGames(
      "V3 · Commons-first",
      "Somente capa e até três imagens com licença aberta reportada no Wikimedia Commons.",
      v3,
      "Uma licença reportada ainda exige conferir identidade, edição, atribuição e página de cada arquivo antes de publicar.",
    ),
  ),
);
await writeFile(
  resolve(target, "permissive.html"),
  shell(
    "V4 · hipótese permissiva",
    "permissive.html",
    renderGames(
      "V4 · hipótese permissiva",
      "Commons primeiro; depois candidatos das fontes já coletadas quando não identificamos proibição explícita.",
      v4,
      "Esta página implementa uma hipótese de produto para comparação. “Não encontramos proibição” não é apresentado como autorização jurídica.",
    ),
  ),
);
const completed = v3.filter((r) => r.media.length >= 4).length;
const permissiveCoverage = v4.filter((r) => r.media.length >= 3).length;
const index = `<h1>Comparação das coletas</h1><p class="lede">Cada versão tem sua própria página e todas as prévias estão embutidas no HTML.</p><div class="stats"><div class="stat"><b>4</b>versões</div><div class="stat"><b>10</b>jogos no piloto</div><div class="stat"><b>${completed}</b>com capa + 3 no Commons</div><div class="stat"><b>${permissiveCoverage}</b>com ≥3 na hipótese</div></div><div class="notice">Compare conteúdo e qualidade; os números indicam disponibilidade na coleta, não aprovação automática.</div><p>Comece pela <a href="commons.html">versão Commons-first</a> ou pela <a href="permissive.html">hipótese permissiva</a>.</p>`;
await writeFile(
  resolve(target, "index.html"),
  shell("Comparação das coletas", "index.html", index),
);
await writeFile(
  resolve(target, "portable.html"),
  shell("Comparação das coletas", "index.html", index),
);
console.log(
  JSON.stringify({
    target,
    pages: 6,
    commonsComplete: completed,
    permissiveWithThree: permissiveCoverage,
  }),
);
