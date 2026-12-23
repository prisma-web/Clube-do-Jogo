import { catalogVariantUrl, imageVariantWidths, type CatalogVariantWidth } from "@clube-do-jogo/domain/catalog-cover";

const VARIANT_QUALITY = 78;
const MAX_PIXELS = 24_000_000;

export async function makeVariant(key: string, body: Uint8Array, width: CatalogVariantWidth): Promise<Uint8Array> {
  const { default: sharp } = await import("sharp");
  const box = key.startsWith("avatars/") ? { width, height: width, fit: "outside" as const } : { width };
  return sharp(body, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({ ...box, withoutEnlargement: true })
    .webp({ quality: VARIANT_QUALITY })
    .toBuffer();
}

export async function putVariants(
  client: { put(key: string, body: Uint8Array, options: { contentType: string }): Promise<void> },
  key: string,
  body: Uint8Array,
  widths: readonly CatalogVariantWidth[] = imageVariantWidths(key),
): Promise<number> {
  for (const width of widths) await client.put(catalogVariantUrl(key, width), await makeVariant(key, body, width), { contentType: "image/webp" });
  return widths.length;
}
