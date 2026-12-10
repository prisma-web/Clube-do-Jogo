"use client";

import { mediaImageDataUrlLength, mediaImageLabels, mediaImageType, type MediaImageRule } from "@clube-do-jogo/domain";
import { uploadMediaPicture, type MediaPictureResponse } from "@clube-do-jogo/data";
import { encodeImage } from "@/components/notes/note-image";
import { apiFetch } from "./api-client";

export const mediaUploadsEnabled = () => process.env.NEXT_PUBLIC_MEDIA_UPLOADS === "1";

function dataUrlBlob(dataUrl: string) {
  const match = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new Error(mediaImageLabels.unreadable);
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: match[1] });
}

export async function uploadPicture<T extends MediaPictureResponse>(endpoint: string, file: File, rule: MediaImageRule): Promise<T> {
  if (!mediaImageType(file.type)) throw new Error(mediaImageLabels.wrongType);
  const encoded = await encodeImage(file, mediaImageDataUrlLength(rule), rule.encodings);
  const blob = dataUrlBlob(encoded);
  const type = mediaImageType(blob.type);
  if (!type) throw new Error(mediaImageLabels.wrongType);
  if (blob.size > rule.maxBytes) throw new Error(mediaImageLabels.tooBigAfterEncoding);
  return uploadMediaPicture<T>({ request: apiFetch }, endpoint, blob, type);
}
