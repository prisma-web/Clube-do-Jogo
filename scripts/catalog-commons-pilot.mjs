import { discoverCommonsMedia } from "../packages/catalog-sources/src/commons.ts";
import { discoverSteamCover } from "../packages/catalog-sources/src/storefront.ts";
import { readFile, mkdir, writeFile, statfs } from "node:fs/promises";
const directory = ".local/cover-pilot";
const collectorVersion = "cover-v2-identity-match";
await mkdir(directory, { recursive: true });
const disk = await statfs(directory);
if (disk.bavail * disk.bsize < 1024 ** 3)
  throw new Error("Less than 1 GiB free");
// Reuse exactly the ten identities of the previous probe; no arbitrary search input.
const cohort = JSON.parse(
  await readFile(".local/media-probe/results.json", "utf8"),
).results;
if (cohort.length !== 10) throw new Error("Expected fixed ten-game pilot");
let results = [];
try {
  const checkpoint = JSON.parse(
    await readFile(`${directory}/results.json`, "utf8"),
  );
  results =
    checkpoint.collectorVersion === collectorVersion
      ? checkpoint.results.filter((r) => r.completeCandidateSet)
      : [];
  if (checkpoint.results.some((r) => r.rateLimited)) {
    const cooldown = Math.max(
      60,
      ...checkpoint.results
        .filter((r) => r.rateLimited)
        .map((r) => r.retryAfterSeconds || 60),
    );
    const wait = Math.max(
      0,
      cooldown * 1000 - (Date.now() - Date.parse(checkpoint.at)),
    );
    if (wait > 60000)
      throw new Error(
        `Source requested a longer cooldown. Retry after ${new Date(Date.now() + wait).toISOString()}`,
      );
    if (wait) {
      console.log(
        `Cooling down ${Math.ceil(wait / 1000)} seconds before resuming`,
      );
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
for (const row of cohort) {
  if (results.some((r) => r.identity.id === row.id)) continue;
  const result = await discoverCommonsMedia({
    id: row.id,
    title:
      row.name === "Ocarina of Time"
        ? "The Legend of Zelda: Ocarina of Time"
        : row.name,
  });
  if (!result.completeCandidateSet) {
    const storefrontCover = await discoverSteamCover({
      id: row.id,
      title:
        row.name === "Ocarina of Time"
          ? "The Legend of Zelda: Ocarina of Time"
          : row.name,
    });
    if (storefrontCover) {
      result.selection.cover = storefrontCover;
      result.selection.selected = storefrontCover;
      result.completeCandidateSet = true;
      result.secondarySource = "steam";
    }
  }
  results.push(result);
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      { at: new Date().toISOString(), collectorVersion, llm: false, results },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      game: row.name,
      categories: result.categories,
      images: result.images.length,
      cover: result.selection.cover?.title,
      brandedFallback: result.selection.brandedFallback?.title,
      selected: result.selection.selected?.title,
      truncated: result.truncated,
      errors: result.errors,
    }),
  );
  if (result.rateLimited) {
    console.log(
      "Rate limited: checkpoint saved. Retry this command later; no further requests in this batch.",
    );
    break;
  }
}
