// Read-only, fixed-cohort experiment. No DB credentials, LLM, or publication path.
import { mkdir, writeFile, statfs } from 'node:fs/promises';
import { resolve } from 'node:path';
import { selectImages } from './catalog-media-selection.mjs';

const games = [
  ['Hades','Q59756366','https://www.supergiantgames.com/games/hades/'],
  ['Celeste','Q28451532','https://www.celestegame.com/'],
  ['Minecraft','Q49740','https://www.minecraft.net/en-us/about-minecraft'],
  ['Half-Life 2','Q193581','https://www.half-life.com/en/halflife2'],
  ["Baldur’s Gate 3",'Q64441774','https://baldursgate3.game/'],
  ['Elden Ring','Q64826862','https://www.bandainamcoent.com/games/elden-ring'],
  ['Ocarina of Time','Q213911','https://www.zelda.com/ocarina-of-time/'],
  ['Persona 5 Royal','Q63385672','https://persona.atlus.com/p5r/'],
  ['NieR: Automata','Q21078985','https://www.platinumgames.com/works/nier-automata'],
  ['Balatro','Q124357469','https://www.playbalatro.com/'],
];
const out = resolve(process.argv[2] || '.local/media-probe');
await mkdir(out, { recursive: true });
const disk = await statfs(out);
if (disk.bavail * disk.bsize < 1024 ** 3) throw new Error('Less than 1 GiB free');
const log = [];
async function get(url, limit = 2_000_000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers: {
    'User-Agent': 'ClubeDoJogoMediaPilot/0.1 (local fixed-cohort research)',
  }});
  log.push({ url, finalUrl: response.url, status: response.status });
  if (!response.ok) { await response.body?.cancel(); throw new Error(`HTTP ${response.status}`); }
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error(`response_exceeds_${limit}`);
    chunks.push(chunk);
  }
  return { bytes: Buffer.concat(chunks), type: response.headers.get('content-type'), url: response.url };
}
const api = (host, params) => `https://${host}/w/api.php?${new URLSearchParams({ format:'json', formatversion:'2', ...params })}`;
const json = async url => JSON.parse((await get(url, new URL(url).hostname === 'www.wikidata.org' ? 8_000_000 : 2_000_000)).bytes.toString());
const clean = s => String(s || '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const entities = (await json(api('www.wikidata.org', { action:'wbgetentities', ids:games.map(g=>g[1]).join('|'), props:'labels|claims', languages:'en|pt|mul' }))).entities;
const results = [];
for (const [name, id, site] of games.filter(g => !process.argv[3] || process.argv[3].split(',').includes(g[1]))) {
  const entity = entities[id];
  const values = prop => (entity.claims?.[prop] || []).map(c=>c.mainsnak?.datavalue?.value).filter(Boolean);
  const row = { name, id, site, images:[], videos:[], errors:[], pageImageCandidates:[], pressLinks:[], dates:values('P577'), platforms:values('P400') };
  for (const filename of values('P18')) {
    try {
      const data = await json(api('commons.wikimedia.org',{ action:'query', titles:`File:${filename}`, prop:'imageinfo', iiprop:'url|size|extmetadata', iiurlwidth:'320' }));
      const info = data.query?.pages?.[0]?.imageinfo?.[0];
      if (!info) throw new Error(`No Commons imageinfo: ${filename}`);
      row.images.push({ role:'wikidata_image_not_necessarily_cover', url:info.thumburl || info.url, originalUrl:info.url,
        source:info.descriptionurl, width:info.width, height:info.height,
        license:clean(info.extmetadata?.LicenseShortName?.value), licenseUrl:info.extmetadata?.LicenseUrl?.value || null,
        artist:clean(info.extmetadata?.Artist?.value), publication:'needs_rights_review' });
    } catch(e) { row.errors.push(String(e)); }
  }
  for (const video of values('P1651')) row.videos.push({ id:video, source:`https://www.wikidata.org/wiki/${id}`, officialVerified:false });
  try {
    const page = await get(site);
    const html = page.bytes.toString().replaceAll('\\/','/').replaceAll('&amp;','&');
    row.finalSite = page.url;
    for (const match of html.matchAll(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([\w-]{11})/g)) {
      if (!row.videos.some(v=>v.id===match[1])) row.videos.push({ id:match[1], source:page.url, officialVerified:false, linkedFromOfficialSite:true });
    }
    for (const tag of html.matchAll(/<(?:img|a|meta)\b[^>]*>/gi)) {
      const attrs = Object.fromEntries([...tag[0].matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1].toLowerCase(),m[2]]));
      const raw = attrs.href || attrs.src || (attrs.property==='og:image' ? attrs.content : null);
      if (!raw) continue;
      let url; try { url = new URL(raw,page.url).href; } catch { continue; }
      if (!url.startsWith('https://')) continue;
      if (/press|media.?kit/i.test(raw)) row.pressLinks.push(url);
      if (!/\.(png|jpe?g|webp)(?:\?|$)/i.test(url)) continue;
      if (row.pageImageCandidates.some(i=>i.url===url)) continue;
      const evidence = `${raw} ${attrs.alt || ''} ${attrs.class || ''}`;
      const role = /screen|gameplay/i.test(evidence) ? 'screenshot_candidate' : /cover|box.?art/i.test(evidence) ? 'cover_candidate' : 'unclassified';
      row.pageImageCandidates.push({url, role, alt:attrs.alt || '', source:page.url, publication:'needs_rights_review'});
    }
    // Prefer explicit screenshot/cover signals; do not treat arbitrary OG art as a cover.
    row.images.push(...selectImages(row.pageImageCandidates,id));
  } catch(e) { row.errors.push(String(e)); }
  for (const video of row.videos.slice(0,3)) {
    try {
      const data = await json(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${video.id}`)}&format=json`);
      Object.assign(video,{title:data.title, author:data.author_name, authorUrl:data.author_url, oembedAvailable:true, playbackTested:false});
    } catch(e) { video.oembedAvailable=false; video.error=String(e); }
  }
  // Private visual inspection only; download neither trailers nor full press-kit archives.
  for (const [i,img] of row.images.entries()) {
    try {
      const data = await get(img.url,1_500_000);
      if (!/^image\/(png|jpeg|webp)/.test(data.type || '')) throw new Error(`unsupported_image_type:${data.type}`);
      img.local = `${id}-${i}.${data.type.includes('png')?'png':data.type.includes('webp')?'webp':'jpg'}`;
      img.bytes = data.bytes.length;
      await writeFile(resolve(out,img.local),data.bytes);
    } catch(e) { img.error=String(e); }
  }
  results.push(row);
  await writeFile(resolve(out,'results.json'),JSON.stringify({at:new Date().toISOString(),llm:false,results,requests:log},null,2));
  console.log(JSON.stringify({name,images:row.images.filter(i=>i.local).length,candidates:row.pageImageCandidates.length,videos:row.videos.map(v=>({id:v.id,title:v.title,ok:v.oembedAvailable})),errors:row.errors}));
}
await writeFile(resolve(out,'index.html'),`<!doctype html><meta charset="utf-8"><title>Piloto de mídia — privado</title><style>body{font:16px system-ui;max-width:1200px;margin:32px auto;background:#16191e;color:#eee}article{border-top:1px solid #555;padding:24px 0}.grid{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;width:350px}img{width:100%;height:230px;object-fit:contain;background:#252a33}a{color:#9bd2ff}figcaption{overflow-wrap:anywhere}</style><h1>Piloto programático · 10 jogos · sem LLM</h1><p>Inspeção privada. Candidatos não aprovados para publicação; oEmbed não comprova reprodução nem licença. Apenas seis candidatos de página por jogo.</p>${results.map(r=>`<article><h2>${escape(r.name)}</h2><p>${escape(r.errors.join('; '))}</p><div class="grid">${r.images.map(i=>`<figure>${i.local?`<img src="${escape(i.local)}" loading="lazy">`:'<p>Prévia indisponível</p>'}<figcaption>${escape(i.role)} · ${escape(i.license || 'direitos pendentes')}<br><a href="${escape(i.source)}">Fonte</a> ${escape(i.error || '')}</figcaption></figure>`).join('')}</div><h3>Vídeos candidatos</h3>${r.videos.map(v=>`<p><a href="https://www.youtube.com/watch?v=${escape(v.id)}">${escape(v.title || v.id)}</a> · ${escape(v.author || 'autor não confirmado')} · reprodução não testada</p>`).join('')}</article>`).join('')}`);
console.log(`Report: ${out}/index.html`);
