import "server-only";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { catalogVariantUrl, isCatalogOriginal, parseLocalCover, probeImage, usableImageUrl, type CatalogVariantWidth } from "@clube-do-jogo/domain";
import { readFileCatalogScreenshot } from "@/lib/file-catalog";
import { publicImageOrigins } from "@/lib/image-hosts";
import { localCatalogDirectory, localCatalogEnabled, readLocalCatalog } from "@/lib/local-catalog";
import { readBodyCapped } from "@/lib/media";

export const SHARE_IMAGE_MAX_BYTES = 4_000_000;
const MAX_SIDE = 6_000;
const TIMEOUT_MS = 4_000;
const VARIANTS_ON = process.env.NEXT_PUBLIC_CATALOG_VARIANTS === "1";
const LOCAL_SCREENSHOT = /^\/api\/local-catalog\/([0-9a-f-]{36})\/screenshots\/([0-9a-f]{64})$/;
const DATA_IMAGE = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export interface SourceImage {
  bytes: Buffer;
  width: number;
  height: number;
}

function checked(bytes: Uint8Array | null): SourceImage | null {
  const probed = bytes && probeImage(bytes);
  if (!probed || Math.max(probed.width, probed.height) > MAX_SIDE) return null;
  return { bytes: Buffer.from(bytes), width: probed.width, height: probed.height };
}

async function localImage(url: string): Promise<Uint8Array | null> {
  if (!localCatalogEnabled()) return null;
  const cover = parseLocalCover(url);
  const screenshot = LOCAL_SCREENSHOT.exec(url);
  const id = cover?.id ?? screenshot?.[1];
  if (!id) return null;
  const game = (await readLocalCatalog()).games.find((entry) => entry.id === id);
  if (!game) return null;
  return screenshot
    ? readFileCatalogScreenshot(localCatalogDirectory(), game, screenshot[2])
    : readFile(resolve(localCatalogDirectory(), "covers", `${game.id}.webp`));
}

export function shareImageAllowed(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, origin, username, password } = new URL(url);
  return protocol === "https:" && !username && !password && publicImageOrigins().includes(origin);
}

async function remoteImage(url: string): Promise<Uint8Array | null> {
  if (!shareImageAllowed(url)) return null;
  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  return readBodyCapped(response, SHARE_IMAGE_MAX_BYTES);
}

async function read(url: string): Promise<SourceImage | null> {
  try {
    const data = DATA_IMAGE.exec(url);
    if (data) return checked(Buffer.from(data[1], "base64"));
    return checked(url.startsWith("/") && !url.startsWith("//") ? await localImage(url) : await remoteImage(url));
  } catch {
    return null;
  }
}

export async function loadShareImage(source: string | null | undefined, variant?: CatalogVariantWidth): Promise<SourceImage | null> {
  const url = usableImageUrl(source);
  if (!url) return null;
  if (VARIANTS_ON && variant && isCatalogOriginal(url)) {
    const small = await read(catalogVariantUrl(url, variant));
    if (small) return small;
  }
  return read(url);
}
