import type { FollowDirection } from "@clube-do-jogo/data";
import { audienceCode, diaryErrorText, type ProfileAudience } from "@clube-do-jogo/domain";
import { userErrorMessage } from "./user-errors";

export const diaryKeys = {
  logs: (userId: string) => `diary:logs:${userId}`,
  shelves: (userId: string) => `diary:shelves:${userId}`,
  favorites: (userId: string) => `diary:favorites:${userId}`,
  lists: (userId: string) => `diary:lists:${userId}`,
  list: (listId: string) => `diary:list:${listId}`,
  stats: (userId: string) => `diary:stats:${userId}`,
  people: (userId: string, direction: FollowDirection) => `diary:people:${direction}:${userId}`,
  preview: (audience: ProfileAudience, rawKey: string) => `preview:${audienceCode(audience)}:${rawKey}`,
  registros: (gameId: string) => `diary:registros:${gameId}`,
  followedRegistros: (gameId: string) => `diary:followed-registros:${gameId}`,
  notedGames: (userId: string) => `diary:noted-games:${userId}`,
  noteTimes: (gameId: string) => `diary:note-times:${gameId}`,
  gameClubs: (gameId: string) => `diary:game-clubs:${gameId}`,
  gameLists: (gameId: string) => `diary:game-lists:${gameId}`,
  publicProfile: (profileId: string) => `profile:public:${profileId}`,
  favorite: (gameId: string) => `diary:favorite:${gameId}`,
  follows: "diary:follows",
  followRequests: "diary:follow-requests",
  visibility: "diary:visibility",
  platforms: "diary:platforms",
} as const;

export function diaryErrorMessage(error: unknown, fallback = "Não foi possível concluir. Tente de novo."): string {
  return diaryErrorText(error) ?? userErrorMessage(error, fallback);
}

export { fetchFavorites, type DiaryGame, type FavoriteEntry } from "@clube-do-jogo/data";
