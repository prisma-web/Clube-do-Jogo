import { catalogVariantUrl, imageVariantWidths } from "../../packages/domain/src/catalog-cover.ts";
import { makeVariant, putVariants } from "../../apps/web/src/lib/media-variants.ts";

export { makeVariant, putVariants };

export const ORIGINAL_KEY = /^(?:catalog\/(?:covers|screenshots)\/[0-9a-f]{64}\.webp|avatars\/[0-9a-f-]{36}\/[0-9a-f]{64}\.(?:webp|jpg|png))$/;

export const variantWidths = (key) => (ORIGINAL_KEY.test(key) ? [...imageVariantWidths(key)] : []);

export const variantKey = (key, width) => catalogVariantUrl(key, width);

export async function planBackfill(client, { limit } = {}) {
  const keys = [];
  for (const prefix of ["catalog/covers/", "catalog/screenshots/", "avatars/"]) keys.push(...(await client.list(prefix)));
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
          report.created += await putVariants(client, entry.key, body, entry.missing);
        } catch (error) {
          report.failed++;
          if (report.failures.length < 20) report.failures.push(`${entry.key}: ${error instanceof Error ? error.message : error}`);
        }
      }
    }),
  );
  return report;
}
