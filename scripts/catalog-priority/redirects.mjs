import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

/** Only observed entity responses establish redirects; matching titles never does. */
export async function readRedirects(directory) {
  const folder = resolve(directory, "cache/entities");
  let files;
  try {
    files = await readdir(folder);
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
  const redirects = {};
  for (const file of files.filter((name) => /^Q\d+\.json$/.test(name))) {
    const qid = file.slice(0, -5);
    const entity = JSON.parse(await readFile(resolve(folder, file), "utf8"));
    if (/^Q\d+$/.test(entity.id) && entity.id !== qid)
      redirects[qid] = entity.id;
  }
  return redirects;
}
