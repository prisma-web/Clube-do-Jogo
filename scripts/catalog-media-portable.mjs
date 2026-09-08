// Private report packaging: preserve originals; embed bounded WebP previews, no remote requests.
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
const exec = promisify(execFile);
for (const folder of ['.local/media-probe', '.local/media-probe-refined']) {
  const dir = resolve(folder);
  let html = await readFile(resolve(dir, 'index.html'), 'utf8');
  const filenames = [...new Set([...html.matchAll(/<img src="(Q\d+-\d+\.(?:png|jpg|webp))"/g)].map(m=>m[1]))];
  const measurements = [];
  for (const filename of filenames) {
    const original = await readFile(resolve(dir,filename));
    const {stdout} = await exec('magick', ['-limit','memory','64MiB','-limit','map','128MiB',resolve(dir,filename),
      '-resize','960x960>','-quality','82','webp:-'], {encoding:'buffer',maxBuffer:2_000_000,timeout:15000});
    const useWebp = stdout.length < original.length;
    const bytes = useWebp ? stdout : original;
    const mime = useWebp || filename.endsWith('.webp') ? 'image/webp' : filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
    html = html.replaceAll(`src="${filename}"`, `src="data:${mime};base64,${bytes.toString('base64')}"`);
    measurements.push({filename, originalBytes:original.length, previewBytes:bytes.length, mime});
  }
  await writeFile(resolve(dir,'portable.html'),html);
  await writeFile(resolve(dir,'compression.json'),JSON.stringify(measurements,null,2));
  console.log(JSON.stringify({folder,images:measurements.length,originalBytes:measurements.reduce((n,r)=>n+r.originalBytes,0),
    previewBytes:measurements.reduce((n,r)=>n+r.previewBytes,0),htmlBytes:Buffer.byteLength(html),
    remainingRelativeImages:/<img src="Q/.test(html)}));
}
