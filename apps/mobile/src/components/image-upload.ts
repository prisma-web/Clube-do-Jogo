import * as ImagePicker from 'expo-image-picker';
import { ApiError, uploadMediaPicture, type MediaPictureResponse } from '@clube-do-jogo/data';
import { checkMediaImage, mediaImageDataUrlLength, mediaImageLabels, reencodedSourceType, toUserError, UserFacingError, type AvatarImageSize, type MediaImageRule, type MediaImageType } from '@clube-do-jogo/domain';
import { getMobileApiTransport } from '@/platform/api-transport';
import { discardFile, encodeImage, keepUserError } from './image-encode';

export type PickedImage = Pick<ImagePicker.ImagePickerAsset, 'uri' | 'width' | 'height' | 'mimeType' | 'fileSize'>;

export interface PreparedImage {
  uri: string;
  dataUrl: string;
  bytes: Uint8Array<ArrayBuffer>;
  type: MediaImageType;
  size: AvatarImageSize;
}

export async function pickImage(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    exif: false,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  return result.canceled ? null : (result.assets?.[0] ?? null);
}

export async function prepareImage(asset: PickedImage, rule: MediaImageRule): Promise<PreparedImage> {
  if (asset.mimeType && !reencodedSourceType(asset.mimeType)) throw new UserFacingError(mediaImageLabels.wrongType);
  const encoded = await encodeImage(asset.uri, rule.encodings, mediaImageDataUrlLength(rule))
    .catch(keepUserError)
    .finally(() => discardFile(asset.uri));
  if (!encoded) throw new UserFacingError(mediaImageLabels.unreadable);
  if (encoded.bytes.byteLength > rule.maxBytes) throw new UserFacingError(mediaImageLabels.tooBigAfterEncoding);
  const checked = checkMediaImage(encoded.bytes, rule);
  if ('problem' in checked) throw new UserFacingError(checked.problem);
  return { uri: encoded.uri, dataUrl: encoded.dataUrl, bytes: encoded.bytes, type: checked.image.type, size: { width: checked.image.width, height: checked.image.height } };
}

export async function uploadImage<T extends MediaPictureResponse = MediaPictureResponse>(image: PreparedImage, path: string): Promise<T> {
  try {
    return await uploadMediaPicture<T>(getMobileApiTransport(), path, image.bytes, image.type);
  } catch (error) {
    throw error instanceof ApiError ? new UserFacingError(error.message) : toUserError(error, mediaImageLabels.uploadFailed);
  }
}
