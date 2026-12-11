export const CLUB_MEMBERS_MAX = 60;
export const SEARCH_RESULTS_MAX = 40;
export const MONTH_DAYS_MAX = 31;
export const FEW_MAX = 12;

export function bounded<T>(items: readonly T[], max: number): readonly T[] {
  if (__DEV__ && items.length > max) console.error(`bounded(): ${items.length} items rendered without virtualization (max ${max}). Render this list with PageList or ScreenList.`);
  return items;
}
