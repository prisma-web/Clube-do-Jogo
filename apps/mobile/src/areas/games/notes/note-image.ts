import { NOTE_IMAGE_DATA_URL_PATTERN, NOTE_IMAGE_TARGET_DATA_URL_LENGTH } from '@clube-do-jogo/data';
import { NOTE_IMAGE_ENCODINGS, noteImageLabels, noteImageProblem, noteImageType, UserFacingError } from '@clube-do-jogo/domain';
import { discardFile, encodeImage, keepUserError, readDataUrl } from '@/components/image-encode';

export type PickedNoteImage = { uri: string; mimeType?: string | null; fileSize?: number | null };

async function readGif(uri: string): Promise<string | null> {
  const raw = await readDataUrl(uri);
  const comma = raw.indexOf(',');
  return comma < 0 ? null : `data:image/gif;base64,${raw.slice(comma + 1)}`;
}

async function encodeNoteImage(source: string): Promise<string | null> {
  const encoded = await encodeImage(source, NOTE_IMAGE_ENCODINGS, NOTE_IMAGE_TARGET_DATA_URL_LENGTH);
  discardFile(encoded?.uri);
  return encoded?.dataUrl ?? null;
}

export async function prepareNoteImage(image: PickedNoteImage): Promise<string> {
  const problem = noteImageProblem({ type: image.mimeType ?? 'image/jpeg', size: image.fileSize }, { reencoded: true });
  if (problem) throw new UserFacingError(problem);
  const gif = noteImageType(image.mimeType) === 'image/gif';
  const dataUrl = await (gif ? readGif(image.uri) : encodeNoteImage(image.uri)).catch(keepUserError).finally(() => discardFile(image.uri));
  if (!dataUrl || !NOTE_IMAGE_DATA_URL_PATTERN.test(dataUrl)) throw new UserFacingError(noteImageLabels.unreadable);
  if (dataUrl.length > NOTE_IMAGE_TARGET_DATA_URL_LENGTH) throw new UserFacingError(noteImageLabels.tooLarge);
  return dataUrl;
}

export async function prepareNoteImageFromUrl(url: string): Promise<string> {
  const dataUrl = await encodeNoteImage(url);
  if (!dataUrl || dataUrl.length > NOTE_IMAGE_TARGET_DATA_URL_LENGTH) throw new Error('image too large');
  return dataUrl;
}
