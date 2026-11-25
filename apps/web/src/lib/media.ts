import "server-only";
import { createHash } from "node:crypto";
import { mediaConfig, type MediaConfig } from "./media-config";
import { checkMediaImage, MEDIA_IMAGE_EXTENSION, type MediaImageRule } from "./media-image";
import { createMediaS3Client, validMediaKey, type MediaS3Client } from "./media-s3";

let cached: { config: MediaConfig; client: MediaS3Client } | null | undefined;

/** The media bucket, or null when MEDIA_* is not configured (pictures stay URL-based then). */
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

/** Reads a request body up to `max` bytes; null when it is larger (without reading the rest). */
export async function readBodyCapped(request: Request, max: number): Promise<Uint8Array | null> {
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

/**
 * Checks an uploaded picture and stores it under `<folder>/<owner>/<sha256>.<ext>` (immutable,
 * never overwritten: the same bytes are the same key, so a repeated upload is a HEAD only).
 */
export async function storePicture(
  folder: "avatars" | "clubs",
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
  if (!(await media.client.head(key)))
    await media.client.put(key, bytes, { contentType: checked.image.type, sha256 });
  return { key, url: publicMediaUrl(media.config, key) };
}
