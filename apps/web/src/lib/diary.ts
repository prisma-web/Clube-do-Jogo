import { queryKeys } from "@clube-do-jogo/data";
import { diaryErrorText, errorLabels } from "@clube-do-jogo/domain";
import { userErrorMessage } from "./user-errors";

export const diaryKeys = queryKeys.diary;

export function diaryErrorMessage(error: unknown, fallback: string = errorLabels.generic): string {
  return diaryErrorText(error) ?? userErrorMessage(error, fallback);
}

export { fetchFavorites, type DiaryGame, type FavoriteEntry } from "@clube-do-jogo/data";
