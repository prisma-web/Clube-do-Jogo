import { NOTE_IMAGE_DATA_URL_PATTERN, NOTE_IMAGE_TARGET_DATA_URL_LENGTH } from '@clube-do-jogo/data';

export const NOTE_IMAGE_TARGET_LENGTH = NOTE_IMAGE_TARGET_DATA_URL_LENGTH;
export const NOTE_IMAGE_MAX_SIDE = 1600;
export const NOTE_IMAGE_MAX_SOURCE_BYTES = 25_000_000;
export const NOTE_IMAGE_MAX_GIF_BYTES = 1_000_000;
export const NOTE_IMAGE_ENCODINGS: ReadonlyArray<readonly [side: number, quality: number]> = [
  [1600, 0.82],
  [1600, 0.7],
  [1280, 0.7],
  [1024, 0.65],
  [800, 0.6],
];

export type PickedImage = {
  base64?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  width?: number | null;
  height?: number | null;
};

export type NoteImagePlan =
  | { kind: 'error'; message: string }
  | { kind: 'ready'; dataUrl: string }
  | { kind: 'encode'; source: string; fallback: string | null };

export const NOTE_IMAGE_MESSAGES = {
  unreadable: 'Não foi possível carregar a imagem selecionada.',
  sourceTooLarge: 'Escolha uma imagem de até 25 MB.',
  gifTooLarge: 'GIFs são guardados sem alteração: escolha um de até 1 MB.',
  notReduced: 'Não foi possível reduzir esta imagem para até 1 MB. Escolha outra imagem.',
} as const;

function mimeOf(image: PickedImage) {
  const mime = (image.mimeType || 'image/jpeg').toLowerCase();
  return mime === 'image/jpg' ? 'image/jpeg' : mime;
}

export function planNoteImage(image: PickedImage): NoteImagePlan {
  if (!image.base64) return { kind: 'error', message: NOTE_IMAGE_MESSAGES.unreadable };
  const bytes = image.fileSize || Math.floor(image.base64.length * 0.75);
  if (bytes > NOTE_IMAGE_MAX_SOURCE_BYTES) return { kind: 'error', message: NOTE_IMAGE_MESSAGES.sourceTooLarge };
  const source = `data:${mimeOf(image)};base64,${image.base64}`;
  const storable = NOTE_IMAGE_DATA_URL_PATTERN.test(source) && source.length <= NOTE_IMAGE_TARGET_LENGTH;
  if (mimeOf(image) === 'image/gif') {
    return storable && bytes <= NOTE_IMAGE_MAX_GIF_BYTES
      ? { kind: 'ready', dataUrl: source }
      : { kind: 'error', message: NOTE_IMAGE_MESSAGES.gifTooLarge };
  }
  const side = Math.max(image.width || 0, image.height || 0);
  if (storable && side > 0 && side <= NOTE_IMAGE_MAX_SIDE) return { kind: 'ready', dataUrl: source };
  return { kind: 'encode', source, fallback: storable ? source : null };
}

export function settleNoteImage(plan: Extract<NoteImagePlan, { kind: 'encode' }>, encoded: string | null): Exclude<NoteImagePlan, { kind: 'encode' }> {
  const candidates = [encoded, plan.fallback].filter((value): value is string =>
    Boolean(value) && NOTE_IMAGE_DATA_URL_PATTERN.test(value as string) && (value as string).length <= NOTE_IMAGE_TARGET_LENGTH);
  candidates.sort((left, right) => left.length - right.length);
  return candidates[0] ? { kind: 'ready', dataUrl: candidates[0] } : { kind: 'error', message: NOTE_IMAGE_MESSAGES.notReduced };
}

export type ImageFraction = { x: number; y: number; width: number; height: number };
export type ImageEncoding = { encodings: ReadonlyArray<readonly [side: number, quality: number]>; target: number; area?: ImageFraction };

export function noteImageEncodeCall(id: string, source: string, encoding?: ImageEncoding): string {
  const extra = encoding ? `, ${JSON.stringify(encoding.encodings)}, ${encoding.target}, ${JSON.stringify(encoding.area ?? null)}` : '';
  return `window.encodeNoteImage(${JSON.stringify(id)}, ${JSON.stringify(source)}${extra});true;`;
}

export type NoteImageEncoderMessage =
  | { type: 'ready' }
  | { type: 'result'; id: string; dataUrl: string | null; error?: string };

export function parseNoteImageEncoderMessage(raw: string): NoteImageEncoderMessage | null {
  try {
    const value = JSON.parse(raw) as Partial<{ type: string; id: string; dataUrl: string | null; error: string }>;
    if (value?.type === 'ready') return { type: 'ready' };
    if (value?.type === 'result' && typeof value.id === 'string') {
      return { type: 'result', id: value.id, dataUrl: typeof value.dataUrl === 'string' ? value.dataUrl : null, error: value.error };
    }
  } catch {
  }
  return null;
}

const ENCODINGS_JSON = JSON.stringify(NOTE_IMAGE_ENCODINGS);

export const NOTE_IMAGE_ENCODER_HTML = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(function () {
  var ENCODINGS = ${ENCODINGS_JSON};
  var TARGET = ${NOTE_IMAGE_TARGET_LENGTH};
  function post(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  function encode(image, side, quality, area) {
    var width = image.naturalWidth;
    var height = image.naturalHeight;
    var part = area ? { x: area.x * width, y: area.y * height, width: area.width * width, height: area.height * height } : { x: 0, y: 0, width: width, height: height };
    var natural = Math.max(part.width, part.height);
    var scale = Math.min(1, side / natural);
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(part.width * scale));
    canvas.height = Math.max(1, Math.round(part.height * scale));
    var context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, part.x, part.y, part.width, part.height, 0, 0, canvas.width, canvas.height);
    var encoded = canvas.toDataURL('image/webp', quality);
    if (encoded.indexOf('data:image/webp') !== 0) {
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      encoded = canvas.toDataURL('image/jpeg', quality);
    }
    canvas.width = 0;
    canvas.height = 0;
    return encoded;
  }
  window.encodeNoteImage = function (id, source, encodings, target, area) {
    var list = encodings || ENCODINGS;
    var limit = target || TARGET;
    var image = new Image();
    image.onload = function () {
      try {
        var smallest = null;
        for (var index = 0; index < list.length; index += 1) {
          var encoded = encode(image, list[index][0], list[index][1], area);
          if (!encoded) break;
          if (!smallest || encoded.length < smallest.length) smallest = encoded;
          if (smallest.length <= limit) break;
        }
        post({ type: 'result', id: id, dataUrl: smallest });
      } catch (error) {
        post({ type: 'result', id: id, dataUrl: null, error: String(error) });
      }
      image.src = '';
    };
    image.onerror = function () { post({ type: 'result', id: id, dataUrl: null, error: 'decode' }); };
    image.src = source;
  };
  post({ type: 'ready' });
})();
</script></body></html>`;

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read'));
    reader.readAsDataURL(blob);
  });
}

export async function readRemoteImage(url: string): Promise<PickedImage> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  const match = /^data:([^;,]*)[^,]*;base64,(.*)$/.exec(await readAsDataUrl(blob));
  if (!match) throw new Error('decode');
  const mimeType = match[1].startsWith('image/') ? match[1] : 'image/jpeg';
  return { base64: match[2], mimeType, fileSize: blob.size };
}
