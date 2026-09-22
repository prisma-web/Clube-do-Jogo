// Isolated, sequential experiment: no database, worker, credentials or LLM calls.
// Run: node scripts/catalog-source-pilot.mjs /absolute/new-output-directory
// Re-render cached results: add --offline. Existing HTML is never overwritten.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { resolve, isAbsolute } from "node:path";
import sharp from "sharp";

sharp.concurrency(1);
sharp.cache(false);
const out = process.argv[2];
if (!out || !isAbsolute(out))
  throw new Error("Provide an absolute output directory");
await mkdir(out, { recursive: true });
const offline = process.argv.includes("--offline");
const destination = resolve(out, "index.html");
try {
  await access(destination);
  throw new Error("index.html already exists; choose a new output directory");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const seeds = [
  [
    "Hades",
    "Q59756366",
    "YZZFlcE0fWE",
    "https://www.supergiantgames.com/games/hades/",
  ],
  ["Celeste", "Q28451532", "FqBj2IGg6Uw", "https://www.celestegame.com/"],
  [
    "Minecraft",
    "Q49740",
    "MmB9b5njVbA",
    "https://www.minecraft.net/en-us/about-minecraft",
  ],
  [
    "Half-Life 2",
    "Q193581",
    null,
    "https://www.half-life.com/en/halflife2/20th",
  ],
  [
    "Baldur’s Gate 3",
    "Q64441774",
    "_TmGocqpY0Y",
    "https://www.youtube.com/watch?v=_TmGocqpY0Y",
  ],
  [
    "Elden Ring",
    "Q64826862",
    "qqiC88f9ogU",
    "https://www.wikidata.org/wiki/Q64826862",
  ],
  [
    "The Legend of Zelda: Ocarina of Time",
    "Q213911",
    null,
    "https://www.nintendo.com/en-gb/Games/Nintendo-64/The-Legend-of-Zelda-Ocarina-of-Time-269536.html",
  ],
  [
    "Persona 5 Royal",
    "Q63385672",
    "gGXpOFD0SDs",
    "https://persona.atlus.com/p5r/",
  ],
  [
    "NieR: Automata",
    "Q21078985",
    "mOQwMLWEJrg",
    "https://www.platinumgames.com/works/nier-automata",
  ],
  ["Balatro", "Q124357469", "2n9pkiuSZLU", "https://www.playbalatro.com/"],
];
const requests = [];
async function get(url, limit = 4_000_000) {
  if (offline) throw new Error("network forbidden in offline mode");
  const r = await fetch(url, {
    signal: AbortSignal.timeout(18000),
    headers: {
      "User-Agent": "ClubeCatalogPilot/1.0 (private source quality experiment)",
    },
  });
  requests.push({ url, status: r.status, at: new Date().toISOString() });
  if (!r.ok) {
    await r.body?.cancel();
    throw new Error(`HTTP ${r.status}`);
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of r.body) {
    size += chunk.length;
    if (size > limit) throw new Error(`Response exceeds ${limit} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const json = async (url) => JSON.parse((await get(url)).toString());
const clean = (s) =>
  String(s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const values = (e, p) =>
  (e.claims?.[p] || [])
    .filter((s) => s.rank !== "deprecated")
    .map((s) => s.mainsnak.datavalue?.value)
    .filter((v) => v != null);
const entitiesUrl = (ids, props = "claims|labels") =>
  `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&ids=${ids.join("|")}&props=${props}&languages=pt|en|mul`;
const meta = (html, key) => {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = Object.fromEntries(
      [...m[0].matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map((m) => [
        m[1],
        m[2],
      ]),
    );
    if (attrs.property === key || attrs.name === key)
      return attrs.content?.trim();
  }
};
let report;
try {
  report = JSON.parse(await readFile(resolve(out, "results.json"), "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
if (report && report.games.length !== seeds.length)
  throw new Error(
    "Incomplete cached run: preserve it and use a new output directory",
  );
if (!report) {
  const entities = (await json(entitiesUrl(seeds.map((s) => s[1])))).entities;
  const ids = [
    ...new Set(
      Object.values(entities)
        .flatMap((e) =>
          ["P400", "P136", "P178"].flatMap((p) =>
            values(e, p).map((v) => v.id),
          ),
        )
        .filter(Boolean),
    ),
  ];
  const labels = {};
  for (let i = 0; i < ids.length; i += 50)
    Object.assign(
      labels,
      (await json(entitiesUrl(ids.slice(i, i + 50), "labels"))).entities,
    );
  const label = (id) =>
    labels[id]?.labels?.pt?.value ||
    labels[id]?.labels?.en?.value ||
    labels[id]?.labels?.mul?.value ||
    id;
  report = {
    at: new Date().toISOString(),
    method:
      "Exact Wikidata identity → Steam library cover + store synopsis; official-site OG fallback. Assisted trailer IDs, automatic oEmbed validation. No LLM subprocess.",
    games: [],
    requests,
  };
  for (const [name, qid, videoId, official] of seeds) {
    const e = entities[qid];
    const game = {
      name,
      qid,
      official,
      platforms: values(e, "P400").map((v) => label(v.id)),
      genres: values(e, "P136").map((v) => label(v.id)),
      developers: values(e, "P178").map((v) => label(v.id)),
      releases: (e.claims?.P577 || [])
        .filter((c) => c.rank !== "deprecated" && c.mainsnak.datavalue)
        .map((c) => ({
          date: c.mainsnak.datavalue.value.time,
          precision: c.mainsnak.datavalue.value.precision,
          qualifiers: c.qualifiers || {},
          references: c.references || [],
        })),
      errors: [],
    };
    game.reviewNotes =
      {
        Q21078985:
          "A arte atual da Steam traz Game of the YoRHa Edition. É uma edição comercial do mesmo jogo, mas ainda exige decidir se esta arte serve para o registro genérico.",
        Q213911:
          "A arte é do jogo original de Nintendo 64. O Wikidata também lista Nintendo 3DS; isso exige revisão de identidade/port/remake, não aceitação automática.",
        Q49740:
          "O resumo é institucional e em inglês, não uma sinopse pronta para o produto. A lista de plataformas mistura sistemas, aparelhos e tecnologias.",
        Q64441774:
          "O vídeo selecionado é um teaser oficial de lançamento, não um trailer longo. A loja retornou a descrição em inglês.",
        Q193581:
          "A descrição curta retornada pela Steam termina em reticências. Sinopse editorial e trailer continuam precisando de revisão.",
      }[qid] || "";
    const appids = values(e, "P1733");
    // Multiple mappings require review, never silently choose an edition.
    if (appids.length === 1) {
      game.appid = appids[0];
      try {
        const store = (
          await json(
            `https://store.steampowered.com/api/appdetails?appids=${game.appid}&l=brazilian`,
          )
        )[game.appid];
        if (!store?.success || store.data.type !== "game")
          throw new Error("Not a game / missing store data");
        game.storeName = store.data.name;
        game.synopsis = {
          text: clean(store.data.short_description),
          source: `https://store.steampowered.com/app/${game.appid}/`,
          method:
            "Extração automática da descrição curta da loja; sem reescrita",
          language: "Idioma retornado pela loja (solicitado pt-BR)",
        };
        game.storeRelease = store.data.release_date;
        game.coverCandidates = [
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appid}/library_600x900_2x.jpg`,
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appid}/library_600x900.jpg`,
          store.data.header_image,
        ]
          .filter(Boolean)
          .map((url, i) => ({
            url,
            kind:
              i < 2 ? "Arte vertical de biblioteca" : "Arte horizontal da loja",
            source: game.synopsis.source,
            method: "Automática por Steam AppID mapeado no Wikidata",
          }));
      } catch (err) {
        game.errors.push(`Steam: ${err.message}`);
      }
    } else if (appids.length > 1)
      game.errors.push("Múltiplos Steam IDs: revisão necessária");
    if (!game.coverCandidates) {
      try {
        const h = (await get(official)).toString();
        const image = meta(h, "og:image");
        game.coverCandidates = image
          ? [
              {
                url: new URL(image, official).href,
                source: official,
                kind: "Arte oficial da página (fallback)",
                method:
                  "Página oficial escolhida assistidamente; extração OG automática",
              },
            ]
          : [];
        game.synopsis = {
          text: clean(meta(h, "og:description") || meta(h, "description")),
          source: official,
          method:
            "Resumo da página oficial, extraído automaticamente; não é uma sinopse editorial",
          language: "Original da fonte",
        };
      } catch (err) {
        game.errors.push(`Official page: ${err.message}`);
      }
    }
    for (const candidate of game.coverCandidates || []) {
      try {
        const bytes = await get(candidate.url, 8_000_000);
        const pipeline = sharp(bytes, { limitInputPixels: 24_000_000 });
        const metadata = await pipeline.metadata();
        if (
          !metadata.width ||
          !metadata.height ||
          Math.min(metadata.width, metadata.height) < 200
        )
          throw new Error("Invalid or undersized image");
        const compressed = await pipeline
          .rotate()
          .resize({
            width: 480,
            height: 720,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 84 })
          .toBuffer();
        const file = `${qid}.webp`;
        await writeFile(resolve(out, file), compressed);
        game.cover = {
          ...candidate,
          width: metadata.width,
          height: metadata.height,
          originalBytes: bytes.length,
          bytes: compressed.length,
          file,
        };
        break;
      } catch (err) {
        game.errors.push(`Cover ${candidate.url}: ${err.message}`);
      }
    }
    if (videoId) {
      try {
        const url = `https://www.youtube.com/watch?v=${videoId}`;
        const data = await json(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
        );
        const discoverySource =
          qid === "Q49740"
            ? url
            : qid === "Q63385672"
              ? "https://persona.atlus.com/p5r/resources/js/top.d7194e2d6bcaddee6e3c.js"
              : official;
        game.trailer = {
          id: videoId,
          url,
          title: data.title,
          channel: data.author_name,
          channelUrl: data.author_url,
          discoverySource,
          method:
            "ID selecionado assistidamente nesta pesquisa; metadados consultados automaticamente",
          oembed: true,
          playbackTested: false,
        };
      } catch (err) {
        game.errors.push(`YouTube: ${err.message}`);
      }
    }
    report.games.push(game);
    await writeFile(
      resolve(out, "results.json"),
      JSON.stringify(report, null, 2),
    );
    console.log(
      JSON.stringify({
        name,
        appid: game.appid,
        cover: game.cover?.kind,
        trailer: game.trailer?.title,
        errors: game.errors,
      }),
    );
  }
}
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const link = (u, t) =>
  `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>`;
const cards = [];
for (const g of report.games) {
  const cover = g.cover
    ? `data:image/webp;base64,${(await readFile(resolve(out, g.cover.file))).toString("base64")}`
    : null;
  const dates = [
    ...new Set(
      g.releases.map((r) =>
        r.precision >= 11
          ? r.date.slice(1, 11)
          : r.precision === 10
            ? r.date.slice(1, 8)
            : r.date.slice(1, 5),
      ),
    ),
  ].sort();
  cards.push(
    `<article data-name="${esc(g.name.toLowerCase())}"><div class="art">${cover ? `<img src="${cover}" alt="Arte oficial de ${esc(g.name)}" width="480" height="720">` : "<p>Imagem pendente</p>"}</div><div class="content"><span class="eyebrow">${esc(g.cover?.kind || "Sem capa")}</span><h2>${esc(g.name)}</h2><p class="synopsis">${esc(g.synopsis?.text || "Sinopse pendente.")}</p><dl><dt>Plataformas registradas</dt><dd>${esc(g.platforms.join(" · ") || "Não informadas")}</dd><dt>Desenvolvimento</dt><dd>${esc(g.developers.join(" · ") || "Não informado")}</dd><dt>Gêneros</dt><dd>${esc(g.genres.join(" · ") || "Não informados")}</dd><dt>Datas registradas no Wikidata</dt><dd>${esc(dates.join(" · ") || "Não informadas")}</dd></dl><p class="note">Datas podem incluir acesso antecipado, regiões e ports; não representam um lançamento global único. Plataformas podem estar incompletas.</p><div class="video">${g.trailer ? `<strong>${esc(g.trailer.title)}</strong><span>${esc(g.trailer.channel)}</span><div class="actions">${link(g.trailer.url, "Assistir no YouTube")}<button type="button" data-video="${esc(g.trailer.id)}">Reproduzir aqui</button></div><div class="player" hidden></div>` : "<strong>Trailer pendente</strong><span>Nenhum vídeo aprovado neste piloto. Não substituído por gameplay aleatório ou trailer de outra edição.</span>"}</div><details><summary>Fontes e limites deste resultado</summary><p>${link(`https://www.wikidata.org/wiki/${g.qid}`, "Metadados: Wikidata (CC0)")} ${g.appid ? `· Steam ID ${esc(g.appid)} · Nome retornado: ${esc(g.storeName)}` : ""}</p>${g.cover ? `<p>${link(g.cover.source, "Origem da arte")} · ${link(g.cover.url, "Arquivo original")}<br>${esc(g.cover.method)}<br>${g.cover.width} × ${g.cover.height} px → WebP ${(g.cover.bytes / 1024).toFixed(0)} KB. Imagem incorporada ao HTML, sem hotlink para exibição.</p>` : ""}${g.synopsis ? `<p>${link(g.synopsis.source, "Fonte do texto")} · ${esc(g.synopsis.method)}. ${esc(g.synopsis.language)}.</p>` : ""}${g.trailer ? `<p>${link(g.trailer.discoverySource, "Referência de descoberta")} · ${link(g.trailer.channelUrl, "Canal")}<br>${esc(g.trailer.method)}. oEmbed respondeu; reprodução e disponibilidade regional não garantidas.</p>` : ""}<p>Uso privado para avaliação. Fonte oficial não equivale a licença geral de redistribuição. Nenhuma mídia publicada no produto.</p>${g.errors.length ? `<details><summary>Tentativas sem resultado (${g.errors.length})</summary><pre>${esc(g.errors.join("\n"))}</pre></details>` : ""}</details></div></article>`,
  );
}
for (let i = 0; i < cards.length; i++) {
  const note = report.games[i].reviewNotes;
  if (note)
    cards[i] = cards[i].replace(
      "</p><dl>",
      `</p><p class="note"><strong>Revisão pendente:</strong> ${esc(note)}</p><dl>`,
    );
}
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Catálogo · piloto de fontes oficiais</title><style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#101417;color:#edf2f3;line-height:1.55}*{box-sizing:border-box}body{margin:0}main{max-width:1140px;margin:auto;padding:40px 24px 80px}header{border-bottom:1px solid #354247;padding-bottom:28px;margin-bottom:28px}.eyebrow{color:#98dac9;font-size:.8rem;letter-spacing:.06em}h1{font-size:clamp(1.8rem,4vw,2.7rem);line-height:1.15;margin:10px 0 16px}h2{font-size:1.65rem;line-height:1.2;margin:7px 0 16px}header p{max-width:78ch;color:#b4c1c6}.stats{color:#edf2f3;font-variant-numeric:tabular-nums}.toolbar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:24px 0}input{background:#1a2328;border:1px solid #66777d;border-radius:5px;color:inherit;font:inherit;padding:10px 12px;max-width:100%;width:340px}article{display:grid;grid-template-columns:240px minmax(0,1fr);gap:32px;padding:30px 0;border-bottom:1px solid #354247}.art{align-self:start;width:100%;aspect-ratio:2/3;background:#1a2226;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:6px}.art img{display:block;width:100%;height:100%;object-fit:contain}.content{min-width:0}.synopsis{margin:0 0 20px;max-width:75ch}dl{display:grid;grid-template-columns:170px minmax(0,1fr);gap:8px 16px;font-size:.9rem}dt,.note{color:#aebcc2}dd{margin:0}.note{font-size:.8rem}.video{border-left:3px solid #70cbb3;padding:12px 16px;margin:22px 0;background:#182126}.video strong,.video span{display:block}.video span{color:#b4c1c6;font-size:.9rem}.actions{display:flex;flex-wrap:wrap;align-items:center;gap:18px;margin-top:12px}a{color:#99e2cf;text-underline-offset:4px}button{font:inherit;font-size:.9rem;color:#eaf6f2;background:#263b35;border:1px solid #629d8c;border-radius:4px;padding:8px 12px;cursor:pointer}summary{cursor:pointer;padding:8px 0}details{color:#b4c1c6;font-size:.85rem}details p{overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere}a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #e7d38a;outline-offset:4px}.player{margin-top:16px;aspect-ratio:16/9}.player iframe{width:100%;height:100%;border:0}.empty{padding:30px 0}[hidden]{display:none!important}@media(max-width:640px){main{padding:24px 16px}article{grid-template-columns:1fr;gap:20px}.art{width:min(240px,100%);margin:auto}dl{grid-template-columns:1fr;gap:3px}dd{margin-bottom:10px}h2{font-size:1.45rem}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style></head><body><main><header><span class="eyebrow">CLUBE DO JOGO / LABORATÓRIO DE CATÁLOGO</span><h1>Uma fonte certa antes de uma busca aberta.</h1><p>Artes oficiais, textos das lojas e metadados do Wikidata. Este teste separa coleta automática de escolhas assistidas; não apresenta os trailers como descoberta autônoma.</p><p class="stats">${report.games.length} jogos · ${report.games.filter((g) => g.cover).length} imagens decodificadas · ${report.games.filter((g) => g.trailer).length} vídeos com oEmbed válido · sem galeria</p><details><summary>Como avaliar e o que este piloto comprova</summary><p>Compare arte, edição do jogo, sinopse e trailer. Capas estão dentro deste arquivo e funcionam offline. Vídeos exigem internet; o botão para o YouTube é a alternativa confiável ao player local, que pode ser bloqueado.</p><p>Coleta sequencial, imagens limitadas a 8 MB antes da compressão, nenhum banco de produção ou processo de IA acionado. Seeds e trailers foram selecionados com assistência nesta conversa; a coleta e a montagem são programáticas. Não é um teste de um agente Luna autônomo.</p><p>Atualização sugerida, ainda não implementada: preservar mídia aprovada; atualizar metadados semanalmente perto do lançamento e a cada 3–6 meses em jogos antigos, priorizando os pesquisados. Mudanças ambíguas vão para revisão, sem sobrescrever decisões aprovadas.</p><p>Coleta: ${esc(report.at)}. Metadados Wikidata CC0. Imagens e textos mantêm os direitos de seus titulares. Evidências técnicas estão no results.json ao lado deste HTML.</p></details></header><div class="toolbar"><label for="search">Encontrar jogo</label><input id="search" type="search" placeholder="Nome do jogo" autocomplete="off"><span id="count" role="status">${report.games.length} jogos</span></div><section aria-label="Resultados do piloto">${cards.join("")}</section><p class="empty" hidden>Nenhum jogo encontrado.</p></main><script>
const search=document.querySelector('#search');search.addEventListener('input',()=>{let count=0;for(const card of document.querySelectorAll('article')){card.hidden=!card.dataset.name.includes(search.value.toLowerCase().trim());if(!card.hidden)count++}document.querySelector('#count').textContent=count+' jogos';document.querySelector('.empty').hidden=count>0});
document.querySelectorAll('[data-video]').forEach(button=>button.addEventListener('click',()=>{if(location.protocol==='file:'){window.open('https://www.youtube.com/watch?v='+button.dataset.video,'_blank','noopener,noreferrer');return}const slot=button.closest('.video').querySelector('.player');if(!slot.hidden){slot.replaceChildren();slot.hidden=true;button.textContent='Reproduzir aqui';return}const frame=document.createElement('iframe');frame.title='Trailer do jogo no YouTube';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='encrypted-media; fullscreen; picture-in-picture';frame.allowFullscreen=true;frame.src='https://www.youtube-nocookie.com/embed/'+button.dataset.video;slot.append(frame);slot.hidden=false;button.textContent='Fechar player'}));
</script></body></html>`;
await writeFile(destination, html, { flag: "wx" });
console.log(
  `HTML: ${destination} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`,
);
