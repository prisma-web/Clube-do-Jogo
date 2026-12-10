import { NOTE_IMAGE_TARGET_DATA_URL_LENGTH } from "@clube-do-jogo/data";
import { croppedImageArea, NOTE_IMAGE_ENCODINGS, NOTE_IMAGE_TYPES, noteImageProblem as fileProblem, scaledImageSize, smallestEncoding, type ImageEncodings } from "@clube-do-jogo/domain";
import type { AvatarCrop } from "@/lib/types";

export const ACCEPTED_NOTE_IMAGE_TYPES: readonly string[] = NOTE_IMAGE_TYPES;
export const MAX_IMAGE_DATA_URL_LENGTH = NOTE_IMAGE_TARGET_DATA_URL_LENGTH;

export function noteImageProblem(file: File): string | null {
  return fileProblem({ type: file.type, size: file.size });
}

function readAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function prepareNoteImage(file: File): Promise<string> {
  if (file.type === "image/gif") return readAsDataUrl(file);
  return encodeImage(file, MAX_IMAGE_DATA_URL_LENGTH, NOTE_IMAGE_ENCODINGS);
}

export async function cropImageFile(file: File, crop: AvatarCrop, frame: { width: number; height: number }): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const area = croppedImageArea(crop, frame, bitmap);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(area.width));
    canvas.height = Math.max(1, Math.round(area.height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível ler a imagem.");
    context.drawImage(bitmap, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.95));
    if (!blob) throw new Error("Não foi possível ler a imagem.");
    return new File([blob], file.name, { type: blob.type });
  } finally {
    bitmap.close();
  }
}

export async function encodeImage(
  file: File,
  maxLength: number,
  encodings: ImageEncodings,
): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return readAsDataUrl(file);
  }
  try {
    const original =
      file.size * 1.4 < maxLength && Math.max(bitmap.width, bitmap.height) <= encodings[0][0]
        ? await readAsDataUrl(file)
        : null;
    return (await encodeBitmap(bitmap, original, maxLength, encodings)) || readAsDataUrl(file);
  } finally {
    bitmap.close();
  }
}

function encodeBitmap(bitmap: ImageBitmap, original: string | null, maxLength: number, encodings: ImageEncodings) {
  return smallestEncoding(
    encodings,
    maxLength,
    async (side, quality) => {
      const { width, height } = scaledImageSize(bitmap, side);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, width, height);
      const encoded = canvas.toDataURL("image/webp", quality);
      if (encoded.startsWith("data:image/webp")) return encoded;
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL("image/jpeg", quality);
    },
    original,
  );
}

function loadCrossOriginImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image unavailable"));
    image.src = url;
  });
}

export async function prepareNoteImageFromUrl(url: string): Promise<string> {
  const image = await loadCrossOriginImage(url);
  const bitmap = await createImageBitmap(image);
  try {
    const encoded = await encodeBitmap(bitmap, null, MAX_IMAGE_DATA_URL_LENGTH, NOTE_IMAGE_ENCODINGS);
    if (!encoded || encoded.length > MAX_IMAGE_DATA_URL_LENGTH) throw new Error("image too large");
    return encoded;
  } finally {
    bitmap.close();
  }
}

export function pastedImageFile(data: DataTransfer | null): File | undefined {
  if (!data) return undefined;
  const fromFiles = Array.from(data.files).find((file) => file.type.startsWith("image/"));
  if (fromFiles) return fromFiles;
  for (const item of Array.from(data.items)) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile() ?? undefined;
  }
  return undefined;
}
