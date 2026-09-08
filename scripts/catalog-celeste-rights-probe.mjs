// Compare the downloaded official screenshots with individually licensed Commons originals.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const titles = Array.from({length:6},(_,i)=>`File:Celeste screenshot 0${i}.png`);
const query = new URLSearchParams({action:'query',format:'json',formatversion:'2',titles:titles.join('|'),prop:'imageinfo',iiprop:'url|size|sha1|extmetadata'});
const response = await fetch(`https://commons.wikimedia.org/w/api.php?${query}`,{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'ClubeDoJogoMediaPilot/0.1 (local research)'}});
if (!response.ok) throw new Error(`HTTP ${response.status}`);
let size=0; const chunks=[];
for await(const chunk of response.body) {size+=chunk.length;if(size>500000)throw new Error('response_too_large');chunks.push(chunk);}
const data=JSON.parse(Buffer.concat(chunks).toString());
const results=[];
for(const page of data.query.pages) {
  const info=page.imageinfo?.[0];
  if(!info)throw new Error(`missing_imageinfo:${page.title}`);
  const index=Number(page.title.match(/0(\d)\.png$/)[1]);
  const bytes=await readFile(`.local/media-probe-refined/Q28451532-${index+1}.png`);
  const sha1=createHash('sha1').update(bytes).digest('hex');
  results.push({title:page.title,source:info.descriptionurl,original:info.url,width:info.width,height:info.height,
    license:info.extmetadata?.LicenseShortName?.value,licenseUrl:info.extmetadata?.LicenseUrl?.value,
    artist:info.extmetadata?.Artist?.value,permission:info.extmetadata?.Permission?.value,
    sameBytes:sha1===info.sha1,officialFileSha1:sha1,commonsSha1:info.sha1,publication:'not_published'});
}
await writeFile('.local/media-probe-refined/celeste-rights.json',JSON.stringify({at:new Date().toISOString(),results},null,2));
console.log(JSON.stringify(results.map(({title,license,sameBytes})=>({title,license,sameBytes})),null,2));
