/**
 * A club's picture: the photo an admin uploaded or, without one, one of the placeholder arts
 * (components/club/club-art.tsx draws them). The art is the one an admin picked in the club's
 * settings (`club_settings.art`) or, when nobody picked one, chosen from the club id, so every member
 * sees the same art and different clubs are likely to differ.
 */

/** How many placeholder arts there are (`CLUB_ARTS` in components/club/club-art.tsx has one per index). */
export const CLUB_ART_COUNT = 10;

export type ClubArtSource = {
  id: string;
  /** The art an admin picked (`club_settings.art`); null or out of range = automatic. */
  art?: number | null;
  /** When the club's photo last changed (`club_settings.picture_updated_at`); null = no photo. */
  pictureVersion?: string | null;
};

/** FNV-1a: small, stable and well spread over uuids. */
function hash(value: string) {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return result >>> 0;
}

/** Whether `art` names one of the arts. */
export function isClubArt(art: number | null | undefined): art is number {
  return typeof art === "number" && Number.isInteger(art) && art >= 0 && art < CLUB_ART_COUNT;
}

/** The art chosen automatically for a club id. */
export function automaticClubArt(clubId: string) {
  return hash(clubId) % CLUB_ART_COUNT;
}

/** The placeholder art a club shows when it has no photo (the picked one, else the automatic one). */
export function clubArt(club: ClubArtSource) {
  return isClubArt(club.art) ? club.art : automaticClubArt(club.id);
}

/** Whether the club has an uploaded photo (fetch it with `useClubPicture`). */
export function hasClubPicture(club: ClubArtSource) {
  return Boolean(club.pictureVersion);
}
