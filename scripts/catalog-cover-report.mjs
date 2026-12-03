import { mkdir, readFile, writeFile } from "node:fs/promises";

const input = JSON.parse(
  await readFile(".local/cover-pilot/results.json", "utf8"),
);
const escape = (value = "") =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const rows = input.results.map((result, index) => {
  const media = result.selection.selected;
  return `<article class="game">
    <div class="visual">${media ? `<img src="/cover-preview/${index}?v=${encodeURIComponent(input.at)}" alt="${escape(`Imagem representativa candidata de ${result.identity.title}`)}">` : `<div class="placeholder" aria-label="Sem imagem encontrada"><span>${escape(result.identity.title)}</span></div>`}</div>
    <div class="body"><h2>${escape(result.identity.title)}</h2>
    <p class="kind">${media ? (result.selection.cover ? "Capa encontrada" : "Logo/wordmark encontrado") : "Sem candidato no Commons"}</p>
    ${media ? `<p>${escape(media.title.replace(/^File:/, ""))}</p><p class="meta">${escape(media.width)} × ${escape(media.height)} · ${escape(media.license || "Direitos não esclarecidos")}</p><a href="${escape(media.sourceUrl)}">Conferir origem e licença</a>` : `<p class="meta">Usa placeholder tipográfico até uma fonte secundária encontrar uma capa ou arte oficial.</p>`}
    </div>
  </article>`;
});
const found = input.results.filter(
  (result) => result.selection.selected,
).length;
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Piloto de capas · Catalog Studio</title><style>
:root{color-scheme:dark;--bg:#101317;--surface:#191e24;--line:#343b44;--text:#f4f6f8;--muted:#aeb7c2;--accent:#7bd7c4}*{box-sizing:border-box}html{scrollbar-gutter:stable}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,sans-serif}main{width:min(1120px,100%);margin:auto;padding:clamp(24px,5vw,56px) clamp(16px,4vw,32px)}h1{font-size:clamp(1.7rem,4vw,2.5rem);line-height:1.15;margin:0 0 10px}.lede{color:var(--muted);max-width:72ch;margin:0 0 32px}.summary{font-variant-numeric:tabular-nums;color:var(--text)}.list{display:grid;gap:1px;background:var(--line);border:1px solid var(--line)}.game{display:grid;grid-template-columns:240px minmax(0,1fr);min-width:0;background:var(--surface)}.visual{width:100%;aspect-ratio:3/2;background:#f1f2f4;display:grid;place-items:center;overflow:hidden}.visual img{width:100%;height:100%;object-fit:contain;padding:18px}.placeholder{width:100%;height:100%;padding:24px;background:#262c34;color:var(--text);display:grid;place-items:center;text-align:center;font-weight:750;font-size:1.2rem}.body{padding:22px 24px;min-width:0}.body h2{font-size:1.18rem;line-height:1.25;margin:0 0 6px}.body p{overflow-wrap:anywhere}.kind{color:var(--accent);font-weight:650;margin:0}.meta{color:var(--muted)}a{color:var(--accent);text-underline-offset:3px}a:focus-visible{outline:3px solid #fff;outline-offset:4px}@media(max-width:620px){.game{grid-template-columns:1fr}.visual{aspect-ratio:16/9}.body{padding:18px}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style></head><body><main><h1>Piloto programático · imagem única</h1><p class="lede"><span class="summary">${found} de ${input.results.length}</span> jogos com candidato. A ordem é capa → arte com título → logo. A galeria não faz parte desta fase; nenhuma imagem foi publicada no produto.</p><div class="list">${rows.join("\n")}</div></main></body></html>`;
await mkdir(".local/cover-report", { recursive: true });
await writeFile(".local/cover-report/index.html", html);
console.log(`Relatório gerado: ${found}/${input.results.length} com candidato`);
