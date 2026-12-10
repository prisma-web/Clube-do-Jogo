import { queryKeys } from "@clube-do-jogo/data";
import { diaryErrorText } from "@clube-do-jogo/domain";
import { userErrorMessage } from "./user-errors";

export const diaryKeys = queryKeys.diary;

export function diaryErrorMessage(error: unknown, fallback = "Não foi possível concluir. Tente de novo."): string {
  return diaryErrorText(error) ?? userErrorMessage(error, fallback);
}

export { fetchFavorites, type DiaryGame, type FavoriteEntry } from "@clube-do-jogo/data";
