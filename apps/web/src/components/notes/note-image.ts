export const ACCEPTED_NOTE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_SOURCE_IMAGE_BYTES = 25_000_000;
export const MAX_IMAGE_DATA_URL_LENGTH = 1_400_000;
const MAX_GIF_BYTES = 1_000_000;
const IMAGE_ENCODINGS: Array<[side: number, quality: number]> = [
  [1600, 0.82],
  [1600, 0.7],
  [1280, 0.7],
  [1024, 0.65],
  [800, 0.6],
];

export function noteImageProblem(file: File): string | null {
  if (!ACCEPTED_NOTE_IMAGE_TYPES.includes(file.type)) return "Use uma imagem PNG, JPEG, WebP ou GIF.";
  if (file.type === "image/gif" && file.size > MAX_GIF_BYTES) return "Escolha um GIF de até 1 MB.";
  if (file.size > MAX_SOURCE_IMAGE_BYTES) return "Escolha uma imagem de até 25 MB.";
  return null;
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
  return encodeImage(file, MAX_IMAGE_DATA_URL_LENGTH, IMAGE_ENCODINGS);
}

export async function encodeImage(
  file: File,
  maxLength: number,
  encodings: ReadonlyArray<[side: number, quality: number]>,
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
    let smallest = original;
    for (const [side, quality] of encodings) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) break;
      context.drawImage(bitmap, 0, 0, width, height);
      let encoded = canvas.toDataURL("image/webp", quality);
      if (!encoded.startsWith("data:image/webp")) {
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        encoded = canvas.toDataURL("image/jpeg", quality);
      }
      if (!smallest || encoded.length < smallest.length) smallest = encoded;
      if (smallest.length <= maxLength) break;
    }
    return smallest || readAsDataUrl(file);
  } finally {
    bitmap.close();
  }
}
