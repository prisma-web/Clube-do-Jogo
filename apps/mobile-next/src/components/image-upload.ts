import * as ImagePicker from 'expo-image-picker';
import { ApiError, uploadMediaPicture, type MediaPictureResponse } from '@clube-do-jogo/data';
import { checkMediaImage, imageBytesProblem, imageSideProblem, mediaImageLabels, mediaImageType, toUserError, UserFacingError, type AvatarImageSize, type MediaImageRule, type MediaImageType } from '@clube-do-jogo/domain';
import { getMobileApiTransport } from '@/platform/api-transport';

export type PickedImage = Pick<ImagePicker.ImagePickerAsset, 'uri' | 'width' | 'height' | 'mimeType' | 'fileSize'>;

export interface PreparedImage {
  uri: string;
  bytes: Uint8Array<ArrayBuffer>;
  type: MediaImageType;
  size: AvatarImageSize;
}

export async function pickImage(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], exif: false });
  return result.canceled ? null : (result.assets?.[0] ?? null);
}

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read'));
    reader.readAsDataURL(blob);
  });
}

async function readBytes(uri: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(uri);
  const match = /^data:[^,]*;base64,(.*)$/.exec(await readDataUrl(await response.blob()));
  if (!match) throw new UserFacingError(mediaImageLabels.unreadable);
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function prepareImage(asset: PickedImage, rule: MediaImageRule): Promise<PreparedImage> {
  if (asset.mimeType && !mediaImageType(asset.mimeType)) throw new UserFacingError(mediaImageLabels.wrongType);
  if (Math.max(asset.width, asset.height) > rule.maxSide) throw new UserFacingError(imageSideProblem(rule));
  if (asset.fileSize && asset.fileSize > rule.maxBytes) throw new UserFacingError(imageBytesProblem(rule));
  const bytes = await readBytes(asset.uri).catch((error: unknown) => {
    throw error instanceof UserFacingError ? error : new UserFacingError(mediaImageLabels.unreadable);
  });
  const checked = checkMediaImage(bytes, rule);
  if ('problem' in checked) throw new UserFacingError(checked.problem);
  return { uri: asset.uri, bytes, type: checked.image.type, size: { width: checked.image.width, height: checked.image.height } };
}

export async function uploadImage<T extends MediaPictureResponse = MediaPictureResponse>(image: PreparedImage, path: string): Promise<T> {
  try {
    return await uploadMediaPicture<T>(getMobileApiTransport(), path, image.bytes, image.type);
  } catch (error) {
    throw error instanceof ApiError ? new UserFacingError(error.message) : toUserError(error, mediaImageLabels.uploadFailed);
  }
}
