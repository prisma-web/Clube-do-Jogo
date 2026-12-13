import sharp from "sharp";
import { catalogVariantUrl } from "../../packages/domain/src/catalog-cover.ts";

export const VARIANT_QUALITY = 78;
export const ORIGINAL_KEY = /^catalog\/(covers|screenshots)\/[0-9a-f]{64}\.webp$/;

export function variantWidths(key) {
  const match = ORIGINAL_KEY.exec(key);
  if (!match) return [];
  return match[1] === "covers" ? [200, 400] : [640];
}

export const variantKey = (key, width) => catalogVariantUrl(key, width);

export async function makeVariant(body, width) {
  return sharp(body, { limitInputPixels: 24_000_000 })
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: VARIANT_QUALITY })
    .toBuffer();
}

export async function putVariants(client, key, body, { missing } = {}) {
  const widths = missing ?? variantWidths(key);
  for (const width of widths) {
    const image = await makeVariant(body, width);
    await client.put(variantKey(key, width), image, { contentType: "image/webp" });
  }
  return widths.length;
}

export async function planBackfill(client, { limit } = {}) {
  const keys = [];
  for (const prefix of ["catalog/covers/", "catalog/screenshots/"]) keys.push(...(await client.list(prefix)));
  const originals = keys.filter((key) => ORIGINAL_KEY.test(key));
  const have = new Set(keys);
  const pending = [];
  let complete = 0;
  for (const key of originals) {
    const missing = variantWidths(key).filter((width) => !have.has(variantKey(key, width)));
    if (missing.length) pending.push({ key, missing });
    else complete++;
  }
  return { originals: originals.length, complete, pending: limit ? pending.slice(0, limit) : pending, pendingTotal: pending.length };
}

export async function runBackfill(client, { execute = false, limit, concurrency = 4, sample = 10 } = {}) {
  const plan = await planBackfill(client, { limit });
  const report = {
    mode: execute ? "execute" : "dry-run",
    originals: plan.originals,
    alreadyComplete: plan.complete,
    pendingObjects: plan.pendingTotal,
    selected: plan.pending.length,
    variantsPlanned: plan.pending.reduce((sum, entry) => sum + entry.missing.length, 0),
    sample: plan.pending.slice(0, sample).flatMap((entry) => entry.missing.map((width) => variantKey(entry.key, width))).slice(0, sample),
    created: 0,
    failed: 0,
    failures: [],
  };
  if (!execute) return report;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, concurrency) }, async () => {
      while (next < plan.pending.length) {
        const entry = plan.pending[next++];
        try {
          const body = await client.get(entry.key);
          if (!body) throw new Error("original vanished");
          report.created += await putVariants(client, entry.key, body, { missing: entry.missing });
        } catch (error) {
          report.failed++;
          if (report.failures.length < 20) report.failures.push(`${entry.key}: ${error instanceof Error ? error.message : error}`);
        }
      }
    }),
  );
  return report;
}
