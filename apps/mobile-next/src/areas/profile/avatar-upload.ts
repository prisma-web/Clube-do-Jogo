import * as ImagePicker from 'expo-image-picker';
import { ApiError, apiRoutes, uploadMediaPicture } from '@clube-do-jogo/data';
import { AVATAR_IMAGE, checkMediaImage, imageBytesProblem, imageSideProblem, mediaImageLabels, mediaImageType, toUserError, UserFacingError, type AvatarImageSize, type MediaImageType } from '@clube-do-jogo/domain';
import { getMobileApiTransport } from '@/platform/api-transport';

export type PickedAvatar = Pick<ImagePicker.ImagePickerAsset, 'uri' | 'width' | 'height' | 'mimeType' | 'fileSize'>;

export interface PreparedAvatar {
  uri: string;
  bytes: Uint8Array<ArrayBuffer>;
  type: MediaImageType;
  size: AvatarImageSize;
}

export async function pickAvatar(): Promise<PickedAvatar | null> {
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

export async function prepareAvatar(asset: PickedAvatar): Promise<PreparedAvatar> {
  if (asset.mimeType && !mediaImageType(asset.mimeType)) throw new UserFacingError(mediaImageLabels.wrongType);
  if (Math.max(asset.width, asset.height) > AVATAR_IMAGE.maxSide) throw new UserFacingError(imageSideProblem(AVATAR_IMAGE));
  if (asset.fileSize && asset.fileSize > AVATAR_IMAGE.maxBytes) throw new UserFacingError(imageBytesProblem(AVATAR_IMAGE));
  const bytes = await readBytes(asset.uri).catch((error: unknown) => {
    throw error instanceof UserFacingError ? error : new UserFacingError(mediaImageLabels.unreadable);
  });
  const checked = checkMediaImage(bytes, AVATAR_IMAGE);
  if ('problem' in checked) throw new UserFacingError(checked.problem);
  return { uri: asset.uri, bytes, type: checked.image.type, size: { width: checked.image.width, height: checked.image.height } };
}

export async function uploadAvatar(avatar: PreparedAvatar): Promise<string> {
  try {
    const { url } = await uploadMediaPicture(getMobileApiTransport(), apiRoutes.mediaAvatar.path, avatar.bytes, avatar.type);
    return url;
  } catch (error) {
    throw error instanceof ApiError ? new UserFacingError(error.message) : toUserError(error, mediaImageLabels.uploadFailed);
  }
}
