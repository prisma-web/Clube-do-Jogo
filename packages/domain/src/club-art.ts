export const CLUB_ART_COUNT = 10;

export type ClubArtSource = {
  id: string;
  art?: number | null;
  pictureVersion?: string | null;
};

function hash(value: string) {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return result >>> 0;
}

export function isClubArt(art: number | null | undefined): art is number {
  return typeof art === 'number' && Number.isInteger(art) && art >= 0 && art < CLUB_ART_COUNT;
}

export function automaticClubArt(clubId: string) {
  return hash(clubId) % CLUB_ART_COUNT;
}

export function clubArt(club: ClubArtSource) {
  return isClubArt(club.art) ? club.art : automaticClubArt(club.id);
}

export function hasClubPicture(club: ClubArtSource) {
  return Boolean(club.pictureVersion);
}
