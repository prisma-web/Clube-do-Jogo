// Offline-only rendering. Preserves collections and prior HTML versions.
// node scripts/catalog-pilot/render.mjs /absolute/collection /absolute/new-report.html
import { readFile, writeFile } from "node:fs/promises";
import { resolve, basename, isAbsolute } from "node:path";
const [directory, destination] = process.argv.slice(2);
if (
  !directory ||
  !destination ||
  !isAbsolute(directory) ||
  !isAbsolute(destination)
)
  throw new Error("Absolute collection directory and new HTML path required");
const report = JSON.parse(
  await readFile(resolve(directory, "results.json"), "utf8"),
);
if (!report.complete) throw new Error("Collection is incomplete");
let reviews = {};
try {
  reviews = JSON.parse(
    await readFile(resolve(directory, "review.json"), "utf8"),
  );
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const passes = [];
for (const file of ["supplement.json", "refinements.json"])
  try {
    passes.push(JSON.parse(await readFile(resolve(directory, file), "utf8")));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
let totalRequests =
  report.requests.length + passes.reduce((s, p) => s + p.requests.length, 0);
for (const review of Object.values(reviews))
  if (review.useCover) {
    if (basename(review.useCover) !== review.useCover)
      throw new Error("Cover record must be local to the collection");
    const record = JSON.parse(
      await readFile(resolve(directory, review.useCover), "utf8"),
    );
    review.cover = record.cover;
    totalRequests += record.requests.length;
  }
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const link = (url, text) =>
  /^https?:\/\//.test(url || "")
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`
    : esc(text);
const games = report.games.map((original) => {
  let g = original;
  for (const pass of passes) {
    const patch = pass.games[g.qid];
    if (patch)
      g = { ...g, ...patch, errors: [...g.errors, ...(patch.errors || [])] };
  }
  const r = reviews[g.qid] || {};
  const trailer = r.trailer === null ? null : r.trailer || g.trailer;
  return {
    ...g,
    ...(r.cover ? { cover: { ...r.cover, mode: "assisted-selection" } } : {}),
    ...(r.synopsis ? { synopsis: r.synopsis } : {}),
    trailer,
    review: r,
  };
});
const counts = {
  images: games.filter((g) => g.cover).length,
  videos: games.filter((g) => g.trailer).length,
  steam: games.filter((g) => g.group === "steam").length,
  autoCovers: report.games.filter((g) => g.cover?.mode === "automatic").length,
  autoVideos: report.games.filter((g) => g.trailer).length,
};
const mode = (m) =>
  ({
    automatic: "Coleta automática",
    "assisted-source": "Fonte indicada + extração automática",
    "assisted-selection": "Escolha assistida",
    "automatic-candidate": "Candidato automático",
  })[m] || "Pendente";
const cards = [];
for (const g of games) {
  const cover = g.cover
    ? `data:image/webp;base64,${(await readFile(resolve(directory, g.cover.file))).toString("base64")}`
    : null;
  const horizontal = g.cover && g.cover.width > g.cover.height;
  const first =
    g.releases.find((r) => r.event === "Lançamento completo") || g.releases[0];
  const releaseRows = g.releases
    .map(
      (r) =>
        `<tr><td>${esc(r.display)}</td><td>${esc(r.event)}</td><td>${esc(r.platform)}</td><td>${esc(r.region)}</td></tr>`,
    )
    .join("");
  const notes = [g.note, g.review.note].filter(Boolean);
  const trailerMode = g.review.trailer
    ? "Escolha assistida"
    : g.trailerMode === "assisted-source"
      ? "Fonte assistida + seleção programática"
      : g.review.trailerVerified
        ? "Candidato automático, identidade revisada"
        : "Candidato automático, ainda não aprovado";
  const video = g.trailer
    ? `<div class="video"><div class="video-copy"><span class="eyebrow">VÍDEO · ${esc(trailerMode)}</span><h3>${esc(g.trailer.title)}</h3><p>${esc(g.trailer.channel)}</p><div class="actions">${link(g.trailer.url, "Assistir no YouTube")}<button type="button" data-video="${esc(g.trailer.id)}" aria-expanded="false">Reproduzir aqui</button></div></div><div class="player" hidden></div></div>`
    : `<figure class="video-fallback"><div class="preview-art"><img data-copy="${g.qid}" alt="" width="640" height="360"></div><figcaption>Imagem do jogo · trailer não selecionado</figcaption></figure>`;
  cards.push(`<article id="${g.qid}" data-group="${g.group}" data-name="${esc(g.name)}" data-trailer="${!!g.trailer}">
    <figure class="cover"><div class="art ${horizontal ? "landscape" : ""}">${cover ? `<img id="cover-${g.qid}" src="${cover}" alt="Arte de ${esc(g.name)}" width="480" height="720">` : "<p>Imagem não encontrada neste teste.</p>"}</div><figcaption>${esc(g.cover?.kind || "Imagem pendente")}<br>${esc(mode(g.cover?.mode))}</figcaption></figure>
    <div class="content"><span class="eyebrow">${g.group === "steam" ? (g.appid ? "STEAM" : "LOTE STEAM · EDIÇÃO/ID PENDENTE") : "FORA DA STEAM"} · ${esc(g.review.coverVerified ? "ARTE CONFERIDA" : "ARTE A CONFERIR")}</span><h2>${esc(g.name)}</h2>
    <p class="synopsis">${esc(g.synopsis?.text || "Sinopse não encontrada na fonte consultada.")}</p>
    ${notes.map((n) => `<p class="warning">${esc(n)}</p>`).join("")}
    <dl><dt>Plataformas</dt><dd>${esc(g.platforms.join(" · ") || "Não informadas")}</dd><dt>Desenvolvimento</dt><dd>${esc(g.developers.join(" · ") || "Não informado")}</dd><dt>Gêneros</dt><dd>${esc(g.genres.join(" · ") || "Não informados")}</dd>${first ? `<dt>${esc(first.event)}</dt><dd><time>${esc(first.display)}</time>${first.platform !== "Não indicada" ? ` · ${esc(first.platform)}` : ""}${first.region !== "Não indicada" ? ` · ${esc(first.region)}` : ""}</dd>` : "<dt>Lançamento</dt><dd>Data não informada</dd>"}</dl>
    ${g.releases.length ? `<details class="releases"><summary>Contexto das datas (${g.releases.length})</summary><p>Eventos registrados no Wikidata; não são datas de atualização do cadastro. A fonte nem sempre informa tipo, plataforma ou região. Esses campos não foram deduzidos.</p><div class="table-scroll" tabindex="0" role="region" aria-label="Datas de lançamento de ${esc(g.name)}"><table><thead><tr><th>Data</th><th>Evento</th><th>Plataforma</th><th>Região</th></tr></thead><tbody>${releaseRows}</tbody></table></div></details>` : ""}
    ${video}
    <details class="sources"><summary>Fontes e revisão</summary><ul><li>${link(`https://www.wikidata.org/wiki/${g.qid}`, "Wikidata: metadados CC0")}${g.appid ? ` · ${link(`https://store.steampowered.com/app/${g.appid}/`, "Página Steam")} · nome retornado: ${esc(g.storeName)}` : ""}</li>${g.cover ? `<li>${link(g.cover.source, "Origem da imagem")} · ${link(g.cover.url, "Arquivo original")}<br>${esc(g.cover.method || mode(g.cover.mode))}. ${g.cover.width} × ${g.cover.height} px; ${(g.cover.bytes / 1024).toFixed(0)} KB após compressão. ${g.review.coverVerified ? "Conferida visualmente nesta conversa." : "Decodificada, mas sem aprovação visual."}</li>` : ""}${g.synopsis ? `<li>${link(g.synopsis.source, "Fonte da sinopse")} · ${esc(g.synopsis.method)}.</li>` : ""}${g.trailer ? `<li>${link(g.trailer.source || g.trailer.discoverySource, "Origem do vídeo")} · ${link(g.trailer.channelUrl, "Canal")}<br>${esc(trailerMode)}. oEmbed respondeu; reprodução integral e disponibilidade regional não verificadas.</li>` : ""}</ul><p>${g.requestCount} requisições na coleta inicial deste jogo, fora consultas compartilhadas. ${g.videoCandidateCount} IDs de vídeo descobertos; no máximo quatro consultados automaticamente.</p>${g.errors.length ? `<p>Falhas registradas: ${esc(g.errors.join(" | "))}</p>` : ""}<p>As fontes oficiais não equivalem a autorização geral de redistribuição. Este é um teste privado, sem publicação no produto.</p></details>
    </div></article>`);
}
let html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>20 jogos · piloto de catálogo</title><style>
:root{color-scheme:dark;background:#101417;color:#edf2f3;font:16px/1.55 system-ui,sans-serif}*{box-sizing:border-box}html{scrollbar-gutter:stable}body{margin:0}main{max-width:1180px;margin:auto;padding:40px 24px 80px}header{border-bottom:1px solid #354247;padding-bottom:26px}.eyebrow{color:#98dac9;font-size:.76rem;letter-spacing:.055em}h1{font-size:clamp(1.8rem,4vw,2.65rem);line-height:1.15;margin:12px 0 18px}header p{max-width:80ch;color:#b4c1c6}h2{font-size:1.6rem;line-height:1.2;margin:9px 0 18px}h3{font-size:1rem;margin:7px 0}.stats{display:flex;flex-wrap:wrap;gap:12px 28px;font-variant-numeric:tabular-nums;margin:24px 0}.stats strong{display:block;font-size:1.5rem}.stats span{color:#b4c1c6;font-size:.86rem}.toolbar{display:flex;align-items:end;gap:16px;flex-wrap:wrap;padding:26px 0}.field{display:grid;gap:6px}.field label{font-size:.86rem;color:#b4c1c6}input,select,button{font:inherit;background:#1a262b;color:#edf2f3;border:1px solid #6b7d84;border-radius:5px;padding:10px 12px;min-height:44px}input{width:320px;max-width:100%}select,button,summary{cursor:pointer}#count{font-variant-numeric:tabular-nums;min-width:8ch;padding-bottom:10px;color:#b4c1c6}article{display:grid;grid-template-columns:240px minmax(0,1fr);gap:34px;padding:32px 0;border-top:1px solid #354247}.cover{margin:0;align-self:start;min-width:0}.art{isolation:isolate;position:relative;width:100%;aspect-ratio:2/3;background:#1c262b;border-radius:6px;overflow:hidden;display:grid;place-items:center}.art>img{width:100%;height:100%;object-fit:contain;position:relative;z-index:1}.landscape:before,.preview-art:before{content:'';position:absolute;inset:-20px;z-index:0;background:var(--art) center/cover;filter:blur(18px) brightness(.45);transform:scale(1.08)}figcaption{font-size:.78rem;color:#aebcc2;margin-top:10px}.content{min-width:0}.synopsis{margin:0 0 20px;max-width:78ch}dl{display:grid;grid-template-columns:180px minmax(0,1fr);gap:8px 16px;font-size:.9rem}dt{color:#aebcc2}dd{margin:0}.warning{padding:10px 14px;background:#28251c;color:#e7d7b5;font-size:.85rem;border-left:2px solid #bc9d67}details{font-size:.85rem;color:#b4c1c6}summary{padding:9px 0;min-height:38px}details p,li{overflow-wrap:anywhere}.table-scroll{overflow:auto;padding-bottom:10px;max-width:100%;scrollbar-gutter:stable}table{border-collapse:collapse;min-width:530px;width:100%;text-align:left}td,th{padding:8px 12px;border-bottom:1px solid #354247;vertical-align:top}th{color:#edf2f3}td:first-child{white-space:nowrap;font-variant-numeric:tabular-nums}.video{margin:22px 0;padding:15px 18px;background:#182126}.video p{margin:0;color:#b4c1c6;font-size:.85rem}.actions{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:14px}button{background:#233b34;border-color:#639a8a;font-size:.85rem}button:hover{background:#304f45}a{color:#99e2cf;text-underline-offset:4px}a:hover{color:#c6fff0}.player{aspect-ratio:16/9;margin-top:16px}.player iframe{border:0;width:100%;height:100%}.video-fallback{margin:22px 0;max-width:410px}.preview-art{position:relative;isolation:isolate;overflow:hidden;aspect-ratio:16/9;background:#1c262b;border-radius:4px;display:grid;place-items:center}.preview-art img{position:relative;z-index:1;width:100%;height:100%;object-fit:contain}.sources{border-top:1px solid #28363c;padding-top:8px}.sources li{margin:12px 0}.sources ul{padding-left:20px}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible,.table-scroll:focus-visible{outline:3px solid #ead591;outline-offset:4px}.empty{padding:32px 0}[hidden]{display:none!important}@media(min-width:1500px){main{max-width:1240px}}@media(max-width:700px){main{padding:24px 16px 50px}article{grid-template-columns:1fr;gap:24px}.cover{width:min(240px,100%);margin:auto}.field{width:100%}input,select{width:100%}dl{grid-template-columns:1fr;gap:3px}dd{margin-bottom:10px}h2{font-size:1.4rem}.stats{gap:14px 24px}.stats>div{min-width:110px}.table-scroll{max-width:100%}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style></head><body><main><header><span class="eyebrow">CLUBE DO JOGO / TESTE DE FONTES · LOTE 02</span><h1>20 jogos. Dentro e fora da Steam.</h1><p>Um lote novo para comparar capas, sinopses, vídeos e metadados. Artes horizontais preservam a imagem inteira; quando falta trailer, a própria arte ocupa o lugar dele.</p><div class="stats"><div><strong>${counts.steam} + ${games.length - counts.steam}</strong><span>com / sem Steam neste lote</span></div><div><strong>${counts.images}/${games.length}</strong><span>imagens disponíveis</span></div><div><strong>${counts.videos}/${games.length}</strong><span>vídeos selecionados</span></div><div><strong>${report.metrics.requests}</strong><span>requisições da coleta inicial</span></div></div><details><summary>Automação, custo observado e limites</summary><p>Coleta inicial: ${counts.autoCovers} imagens obtidas sem indicar uma página específica além do cadastro do Wikidata; ${report.games.filter((g) => g.cover?.mode === "assisted-source").length} com fonte indicada assistidamente. ${counts.autoVideos} candidatos a vídeo passaram pelo filtro automático de título. Isso não equivale a aprovação editorial.</p><p>Seleção do lote e resolução dos IDs foram assistidas nesta conversa. A revisão posterior é identificada em cada ficha e não entra nos números da coleta automática. Não houve execução de agente Luna nem uso de API paga de LLM. Coleta sequencial: ${(report.metrics.durationMs / 60000).toFixed(1)} min; ${(report.metrics.downloadBytes / 1e6).toFixed(1)} MB recebidos; ${(games.reduce((s, g) => s + (g.cover?.bytes || 0), 0) / 1e6).toFixed(2)} MB de imagens comprimidas. Esses números não incluem esta conversa, a descoberta dos IDs ou pesquisas/revisões posteriores.</p><p>Capas incorporadas e sinopses funcionam offline. Vídeos exigem internet; no arquivo local, use o link para o YouTube. Nenhum trailer foi baixado. oEmbed confirma metadados acessíveis, não reprodução integral. A política de atualizações periódicas ainda não está sendo testada aqui.</p><p>Coleta: ${esc(report.at)}. Metadados Wikidata CC0; textos e imagens mantêm os direitos dos titulares. Evidências e intervenções: results.json e review.json na pasta desta entrega.</p></details></header><div class="toolbar"><div class="field"><label for="search">Encontrar jogo</label><input type="search" id="search" placeholder="Nome do jogo" autocomplete="off"></div><div class="field"><label for="group">Mostrar</label><select id="group"><option value="all">Todos os jogos</option><option value="steam">Com Steam</option><option value="non-steam">Fora da Steam</option><option value="no-trailer">Sem trailer</option></select></div><span id="count" role="status">${games.length} jogos</span></div><section aria-label="Fichas dos jogos">${cards.join("")}</section><p class="empty" hidden>Nenhum jogo encontrado com esses filtros.</p></main><script>
const normalize=s=>s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();
const search=document.querySelector('#search'),group=document.querySelector('#group');
function filter(){let count=0;for(const card of document.querySelectorAll('article')){const text=normalize(card.dataset.name).includes(normalize(search.value.trim()));const matches=group.value==='all'||(group.value==='no-trailer'?card.dataset.trailer==='false':card.dataset.group===group.value);card.hidden=!(text&&matches);if(!card.hidden)count++;else card.querySelector('[data-video][aria-expanded="true"]')?.click()}document.querySelector('#count').textContent=count+' jogos';document.querySelector('.empty').hidden=count>0}
search.addEventListener('input',filter);group.addEventListener('change',filter);
for(const img of document.querySelectorAll('.art>img'))img.parentElement.style.setProperty('--art','url("'+img.src+'")');
for(const img of document.querySelectorAll('[data-copy]')){const original=document.getElementById('cover-'+img.dataset.copy);if(original){img.src=original.src;img.parentElement.style.setProperty('--art','url("'+original.src+'")')}else{img.remove();}}
for(const button of document.querySelectorAll('[data-video]')){if(location.protocol==='file:'){button.hidden=true;continue}button.addEventListener('click',()=>{const slot=button.closest('.video').querySelector('.player');if(!slot.hidden){slot.replaceChildren();slot.hidden=true;button.textContent='Reproduzir aqui';button.setAttribute('aria-expanded','false');return}const frame=document.createElement('iframe');frame.title='Vídeo do jogo no YouTube';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='encrypted-media; fullscreen; picture-in-picture';frame.allowFullscreen=true;frame.src='https://www.youtube-nocookie.com/embed/'+button.dataset.video;slot.append(frame);slot.hidden=false;button.textContent='Fechar player';button.setAttribute('aria-expanded','true')})}
</script></body></html>`;
const extraInfo = `<p class="note">${totalRequests} requisições registradas somando coleta, fontes alternativas e refinamentos. Nove vínculos Steam foram resolvidos automaticamente; Disco Elysium ficou com a edição em revisão.</p>`;
html = html.replace(
  "<details><summary>Automação, custo observado e limites</summary>",
  `<details><summary>Automação, custo observado e limites</summary>${extraInfo}`,
);
await writeFile(destination, html, { flag: "wx" });
console.log(
  JSON.stringify({ html: destination, bytes: Buffer.byteLength(html), counts }),
);
