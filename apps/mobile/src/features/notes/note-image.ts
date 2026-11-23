import { NOTE_IMAGE_DATA_URL_PATTERN, NOTE_IMAGE_TARGET_DATA_URL_LENGTH } from '@clube-do-jogo/data';

/**
 * Note images live as base64 data URLs in game_notes, and the server refuses data URLs above
 * 1 500 000 characters (20261126040000_payload_limits.sql). Like the web composer
 * (apps/web/src/components/notes-chat.tsx), photos are stored at most 1600 px on the longest
 * side as WebP (JPEG where WebP cannot be encoded), stepping size and quality down until the
 * data URL fits the target; GIFs keep their animation and are stored as they are.
 *
 * The app has no native image encoder, so the re-encoding runs on a canvas inside an invisible
 * WebView (react-native-webview is already linked). NOTE_IMAGE_ENCODER_HTML holds that page; it
 * is a plain string because Hermes cannot stringify compiled functions.
 */
export const NOTE_IMAGE_TARGET_LENGTH = NOTE_IMAGE_TARGET_DATA_URL_LENGTH;
export const NOTE_IMAGE_MAX_SIDE = 1600;
/** Larger originals are refused before being read into memory. */
export const NOTE_IMAGE_MAX_SOURCE_BYTES = 25_000_000;
/** GIFs are not re-encoded (it would drop the animation): base64 adds a third. */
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

/** Decides, from what the picker returned, whether the image can be stored as is or must be re-encoded. */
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

/** The value to store once the encoder answered (or failed): the smallest storable candidate. */
export function settleNoteImage(plan: Extract<NoteImagePlan, { kind: 'encode' }>, encoded: string | null): Exclude<NoteImagePlan, { kind: 'encode' }> {
  const candidates = [encoded, plan.fallback].filter((value): value is string =>
    Boolean(value) && NOTE_IMAGE_DATA_URL_PATTERN.test(value as string) && (value as string).length <= NOTE_IMAGE_TARGET_LENGTH);
  candidates.sort((left, right) => left.length - right.length);
  return candidates[0] ? { kind: 'ready', dataUrl: candidates[0] } : { kind: 'error', message: NOTE_IMAGE_MESSAGES.notReduced };
}

/** JavaScript injected into the encoder page for one job. */
export function noteImageEncodeCall(id: string, source: string): string {
  return `window.encodeNoteImage(${JSON.stringify(id)}, ${JSON.stringify(source)});true;`;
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
    // not ours
  }
  return null;
}

const ENCODINGS_JSON = JSON.stringify(NOTE_IMAGE_ENCODINGS);

export const NOTE_IMAGE_ENCODER_HTML = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(function () {
  var ENCODINGS = ${ENCODINGS_JSON};
  var TARGET = ${NOTE_IMAGE_TARGET_LENGTH};
  function post(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  function encode(image, side, quality) {
    var natural = Math.max(image.naturalWidth, image.naturalHeight);
    var scale = Math.min(1, side / natural);
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    var context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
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
  window.encodeNoteImage = function (id, source) {
    var image = new Image();
    image.onload = function () {
      try {
        var smallest = null;
        for (var index = 0; index < ENCODINGS.length; index += 1) {
          var encoded = encode(image, ENCODINGS[index][0], ENCODINGS[index][1]);
          if (!encoded) break;
          if (!smallest || encoded.length < smallest.length) smallest = encoded;
          if (smallest.length <= TARGET) break;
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
