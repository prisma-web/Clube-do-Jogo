import type { AvatarCrop, Profile, UserPlatform } from '@clube-do-jogo/domain';
import type { DataScope } from './client';

/** Database limits (20261126040000_payload_limits.sql); inputs should cap typing at these. */
export const PROFILE_NAME_MAX_LENGTH = 100;
export const PROFILE_BIO_MAX_LENGTH = 1000;
export const PROFILE_URL_MAX_LENGTH = 2048;
export const PLATFORM_NAME_MAX_LENGTH = 120;
export const PLATFORM_ABBREVIATION_MAX_LENGTH = 40;

/** Same rule as the profiles_avatar_url_valid / user_platforms_fields_valid constraints. */
export function isStoredImageUrl(value: string): boolean {
  return value.length <= PROFILE_URL_MAX_LENGTH && /^(https:)?\/\/\S+$/.test(value);
}

export type ProfilePatch = Partial<Pick<Profile, 'name' | 'bio' | 'avatar_url' | 'avatar_crop'>>;

export interface ProfileUpdateInput extends DataScope {
  patch: ProfilePatch;
}

export interface PlatformSearchQuery extends DataScope {
  query: string;
}

export interface UserPlatformInput {
  igdb_platform_id: number;
  name: string;
  abbreviation?: string | null;
  logo_url?: string | null;
}

export interface UserPlatformMutation extends DataScope {
  platform: UserPlatformInput;
}

export interface UserPlatformRemoval extends DataScope {
  igdbPlatformId: number;
}

export type { AvatarCrop, Profile, UserPlatform };
