import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { imageHasMetadata, scaledImageSize, smallestEncoding, type ImageEncodings, type ImageSize } from '@clube-do-jogo/domain';

export type ImageArea = { x: number; y: number; width: number; height: number };
export type EncodedImage = { dataUrl: string; uri: string; bytes: Uint8Array<ArrayBuffer> } & ImageSize;

const MAX_LOADED_SIDE = 4096;

export function dataUrlBytes(dataUrl: string): Uint8Array<ArrayBuffer> | null {
  const match = /^data:[^,]*;base64,(.*)$/.exec(dataUrl);
  if (!match) return null;
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function readDataUrl(uri: string): Promise<string> {
  return fetch(uri)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.blob();
    })
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error ?? new Error('read'));
          reader.readAsDataURL(blob);
        }),
    );
}

function loadBound(encodings: ImageEncodings, area: ImageArea | null) {
  const side = Math.max(...encodings.map(([value]) => value));
  return Math.min(MAX_LOADED_SIDE, Math.ceil(area ? side / Math.min(area.width, area.height) : side));
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function cropRect(area: ImageArea, size: ImageSize) {
  const width = clamp(Math.round(area.width * size.width), 1, size.width);
  const height = clamp(Math.round(area.height * size.height), 1, size.height);
  return {
    originX: clamp(Math.round(area.x * size.width), 0, size.width - width),
    originY: clamp(Math.round(area.y * size.height), 0, size.height - height),
    width,
    height,
  };
}

export async function encodeImage(source: string, encodings: ImageEncodings, maxLength: number, area: ImageArea | null = null): Promise<EncodedImage | null> {
  const bound = loadBound(encodings, area);
  const loader = ImageManipulator.manipulate(source, { maxWidth: bound, maxHeight: bound });
  const loaded = await loader.renderAsync().finally(() => loader.release());
  const files = new Map<string, { uri: string } & ImageSize>();
  try {
    const crop = area ? cropRect(area, loaded) : null;
    const base = crop ?? { width: loaded.width, height: loaded.height };
    const dataUrl = await smallestEncoding(encodings, maxLength, async (side, quality) => {
      const context = ImageManipulator.manipulate(loaded);
      if (crop) context.crop(crop);
      const size = scaledImageSize(base, side);
      if (size.width !== base.width || size.height !== base.height) context.resize(size);
      const image = await context.renderAsync();
      try {
        const saved = await image.saveAsync({ base64: true, compress: quality, format: SaveFormat.WEBP });
        if (!saved.base64) return null;
        const encoded = `data:image/webp;base64,${saved.base64}`;
        files.set(encoded, { uri: saved.uri, width: saved.width, height: saved.height });
        return encoded;
      } finally {
        image.release();
        context.release();
      }
    });
    const file = dataUrl ? files.get(dataUrl) : null;
    const bytes = dataUrl ? dataUrlBytes(dataUrl) : null;
    if (!dataUrl || !file || !bytes || imageHasMetadata(bytes)) return null;
    return { dataUrl, bytes, ...file };
  } finally {
    loaded.release();
  }
}
