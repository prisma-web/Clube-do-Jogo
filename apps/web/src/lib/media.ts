import "server-only";
import { createHash } from "node:crypto";
import { mediaConfig, mediaPrivateConfig, type MediaConfig, type MediaS3Config } from "./media-config";
import { checkMediaImage, checkNoteImage, MEDIA_IMAGE_EXTENSION, noteImageKey, noteImageKeyOwnedBy, type MediaImageRule } from "@clube-do-jogo/domain";
import { createMediaS3Client, PRIVATE_IMMUTABLE_CACHE, validMediaKey, type MediaS3Client } from "./media-s3";
import { putVariants } from "./media-variants";

let cached: { config: MediaConfig; client: MediaS3Client } | null | undefined;

export function serverMedia() {
  if (cached !== undefined) return cached;
  const config = mediaConfig();
  cached = config ? { config, client: createMediaS3Client(config) } : null;
  return cached;
}

export function publicMediaUrl(config: Pick<MediaConfig, "publicUrl">, key: string) {
  if (!validMediaKey(key)) throw new Error("Invalid media key");
  return `${config.publicUrl}/${key}`;
}

export async function readBodyCapped(request: Pick<Request, "headers" | "body">, max: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > max) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function storePicture(
  folder: "avatars" | "clubs" | "games",
  owner: string,
  bytes: Uint8Array,
  rule: MediaImageRule,
): Promise<{ problem: string } | { url: string; key: string }> {
  const media = serverMedia();
  if (!media) return { problem: "Envio de imagens indisponível." };
  const checked = checkMediaImage(bytes, rule);
  if ("problem" in checked) return checked;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const key = `${folder}/${owner}/${sha256}.${MEDIA_IMAGE_EXTENSION[checked.image.type]}`;
  if (!(await media.client.head(key))) {
    await putVariants(media.client, key, bytes).catch((error) =>
      console.error("Image variants failed:", error instanceof Error ? error.message : "unknown error"),
    );
    await media.client.put(key, bytes, { contentType: checked.image.type, sha256 });
  }
  return { key, url: publicMediaUrl(media.config, key) };
}

let privateCached: { config: MediaS3Config; client: MediaS3Client } | null | undefined;

export function serverPrivateMedia() {
  if (privateCached !== undefined) return privateCached;
  const config = mediaPrivateConfig();
  privateCached = config ? { config, client: createMediaS3Client(config) } : null;
  return privateCached;
}

export async function storeNoteImage(userId: string, bytes: Uint8Array): Promise<{ problem: string } | { key: string }> {
  const media = serverPrivateMedia();
  if (!media) return { problem: "Envio de imagens indisponível." };
  const checked = checkNoteImage(bytes);
  if ("problem" in checked) return checked;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const key = noteImageKey(userId, sha256, checked.type);
  if (!noteImageKeyOwnedBy(key, userId)) return { problem: "Envio de imagens indisponível." };
  if (!(await media.client.head(key)))
    await media.client.put(key, bytes, { contentType: checked.type, cacheControl: PRIVATE_IMMUTABLE_CACHE, sha256 });
  return { key };
}

export const NOTE_IMAGE_URL_WINDOW_MS = 60 * 60_000;

export async function signNoteImageUrls(keys: readonly string[], now = Date.now()) {
  const media = serverPrivateMedia();
  if (!media) throw new Error("Private media is not configured");
  const signedAt = new Date(Math.floor(now / NOTE_IMAGE_URL_WINDOW_MS) * NOTE_IMAGE_URL_WINDOW_MS);
  const expiresIn = (2 * NOTE_IMAGE_URL_WINDOW_MS) / 1000;
  const urls: Record<string, string> = {};
  for (const key of keys) urls[key] = await media.client.presign(key, { expiresIn, signedAt });
  return { urls, expiresAt: new Date(signedAt.getTime() + expiresIn * 1000).toISOString() };
}
