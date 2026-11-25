"use client";

import { encodeImage } from "@/components/notes/note-image";
import { MEDIA_IMAGE_TYPES, type MediaImageRule } from "./media-image";

export const mediaUploadsEnabled = () => process.env.NEXT_PUBLIC_MEDIA_UPLOADS === "1";

function dataUrlBlob(dataUrl: string) {
  const match = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new Error("Não foi possível ler essa imagem. Escolha outra.");
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: match[1] });
}

export async function uploadPicture<T extends { url: string }>(endpoint: string, file: File, rule: MediaImageRule): Promise<T> {
  if (!(MEDIA_IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error("Use uma imagem PNG, JPEG ou WebP.");
  const encoded = await encodeImage(file, Math.floor(rule.maxBytes / 3) * 4, rule.encodings);
  const blob = dataUrlBlob(encoded);
  if (blob.size > rule.maxBytes) throw new Error("A imagem ficou grande demais. Escolha outra imagem.");
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
  const body = (await response.json().catch(() => ({}))) as Partial<T> & { error?: string };
  if (!response.ok || typeof body.url !== "string") throw new Error(body.error || "Não foi possível enviar a foto agora.");
  return body as T;
}
