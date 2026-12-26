import { dayDistance } from './club-view';
import { formatLocalClock } from './dates';
import { fromLocalInputValue } from './when';
import {
  computeBolaoLeaderboard,
  isBolaoVotingOpen,
  type GotyBolaoProgress,
  type GotyBolaoSubmission,
  type GotyBolaoVote,
  type GotyCategory,
  type GotyCategorySection,
  type GotyEventConfig,
  type GotyEventStatus,
  type GotyFullState,
  type GotyLeaderboardEntry,
  type GotyNominee,
  type GotyPersonalPick,
  type GotyResults,
  type GotySearchGameResult,
} from './goty';
import {
  gotyBallotFilterLabels,
  gotyCategorySectionLabels,
  gotyCategorySectionOrder,
  gotyCopy,
  gotyEventStatusLabels,
  type GotyBallotFilter,
} from './labels';
import type { Profile } from './types';

export const GOTY_PATH = '/goty-2026';
export const GOTY_MAIN_CATEGORY = 'game-of-the-year';

const deadlineFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const longDateFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });

export function formatGotyDeadline(value: string): string {
  return deadlineFormat.format(new Date(value));
}

export function formatGotyDay(value: string): string {
  return longDateFormat.format(new Date(value));
}

export function formatGotyCeremony(value: string): string {
  return `${formatGotyDay(value)}, ${formatLocalClock(value)}`;
}

export type GotyPhase = 'upcoming' | 'open' | 'closed' | 'results';

export function gotyPhase(event: GotyEventConfig, now = new Date()): GotyPhase {
  if (event.status === 'results_published') return 'results';
  if (isBolaoVotingOpen(event, now)) return 'open';
  if (event.status === 'open' && event.voting_opens_at && new Date(event.voting_opens_at) > now) return 'upcoming';
  return 'closed';
}

export function gotyTiming(event: GotyEventConfig, now = new Date()): string {
  const phase = gotyPhase(event, now);
  if (phase === 'results') return gotyCopy.resultsPublished;
  if (phase === 'upcoming') return gotyCopy.votingOpensAt(formatGotyDeadline(event.voting_opens_at!));
  if (phase === 'closed') return gotyCopy.votingClosed;
  if (!event.voting_closes_at) return gotyCopy.votingOpen;
  const days = dayDistance(new Date(event.voting_closes_at), now);
  if (days > 1) return gotyCopy.votingClosesInDays(days);
  if (days === 1) return gotyCopy.votingClosesTomorrow(formatLocalClock(event.voting_closes_at));
  return gotyCopy.votingClosesToday(formatLocalClock(event.voting_closes_at));
}

export const GOTY_SECTIONS: ReadonlyArray<{ id: GotyCategorySection; label: string }> = gotyCategorySectionOrder.map(id => ({
  id,
  label: gotyCategorySectionLabels[id],
}));

export function sectionLabel(section: GotyCategorySection): string {
  return gotyCategorySectionLabels[section] ?? '';
}

export function orderedCategories(categories: readonly GotyCategory[]): GotyCategory[] {
  return gotyCategorySectionOrder.flatMap(id =>
    categories.filter(category => category.section === id).sort((a, b) => a.display_order - b.display_order),
  );
}

export function titleKey(title: string): string {
  return title.trim().toLocaleLowerCase('pt-BR');
}

export interface GotyCoverSource {
  image_url?: string | null;
  game_image_url?: string | null;
  game_id?: string | null;
  title?: string;
  game_title?: string;
}

export function coverIndex(categories: readonly GotyCategory[]): (game: GotyCoverSource) => string | null {
  const byKey = new Map<string, string>();
  for (const category of categories)
    for (const nominee of category.nominees) {
      if (!nominee.image_url || nominee.nominee_kind !== 'game') continue;
      if (nominee.game_id) byKey.set(`id:${nominee.game_id}`, nominee.image_url);
      byKey.set(`title:${titleKey(nominee.title)}`, nominee.image_url);
    }
  return game =>
    game.image_url ||
    game.game_image_url ||
    (game.game_id ? byKey.get(`id:${game.game_id}`) : undefined) ||
    byKey.get(`title:${titleKey(game.title ?? game.game_title ?? '')}`) ||
    null;
}

export function pickMetaLine(
  pick: Pick<GotyPersonalPick, 'game_release_year' | 'game_genres' | 'game_platforms'>,
  options: { yearPrefix?: string; genres?: number; platforms?: number } = {},
): string {
  return [
    pick.game_release_year ? `${options.yearPrefix ?? ''}${pick.game_release_year}` : null,
    ...(pick.game_genres || []).slice(0, options.genres ?? 2),
    ...(pick.game_platforms || []).slice(0, options.platforms ?? 2),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function monogram(title: string): string {
  const words = title
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '26';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export type GotyVerdict = 'hit' | 'miss' | null;

export function gotyVerdict(category: GotyCategory, chosenId: string | null | undefined): GotyVerdict {
  if (!category.winner_nominee_id || !chosenId) return null;
  return category.winner_nominee_id === chosenId ? 'hit' : 'miss';
}

export function gotyVerdictLabel(verdict: Exclude<GotyVerdict, null>): string {
  return verdict === 'hit' ? gotyCopy.hit : gotyCopy.miss;
}

export function gotyNomineeOf(category: GotyCategory, nomineeId: string | null | undefined): GotyNominee | null {
  return category.nominees.find(nominee => nominee.id === nomineeId) ?? null;
}

export function gotyWinnerOf(category: GotyCategory): GotyNominee | null {
  return gotyNomineeOf(category, category.winner_nominee_id);
}

export function nextPendingCategory(
  ordered: readonly GotyCategory[],
  answered: ReadonlyMap<string, unknown> | ReadonlySet<string>,
  from: number,
): GotyCategory | null {
  for (let step = 1; step <= ordered.length; step += 1) {
    const category = ordered[(from + step) % ordered.length];
    if (!answered.has(category.id)) return category;
  }
  return null;
}

export function gotyLeaderboard(state: GotyFullState): GotyLeaderboardEntry[] {
  return computeBolaoLeaderboard(state.categories, state.bolaoVotes, state.bolaoSubmissions, state.profiles);
}

export function myBolaoPicks(votes: readonly GotyBolaoVote[], userId: string): Map<string, string> {
  return new Map(votes.filter(vote => vote.user_id === userId).map(vote => [vote.category_id, vote.nominee_id]));
}

export function gotyMainCategory(categories: readonly GotyCategory[]): GotyCategory | null {
  return categories.find(category => category.slug === GOTY_MAIN_CATEGORY) ?? null;
}

export interface GotyHeroView {
  main: GotyCategory | null;
  chosen: GotyNominee | null;
  winner: GotyNominee | null;
  caption: string;
  guessers: Profile[];
}

export function gotyHeroView(state: GotyFullState | undefined, userId: string): GotyHeroView {
  const main = state ? gotyMainCategory(state.categories) : null;
  const myGuess = main && state ? state.bolaoVotes.find(vote => vote.user_id === userId && vote.category_id === main.id) : undefined;
  const chosen = main ? gotyNomineeOf(main, myGuess?.nominee_id) : null;
  const winner = main ? gotyWinnerOf(main) : null;
  const caption = winner
    ? gotyCopy.heroCaptionWinner(winner.title)
    : chosen
      ? gotyCopy.heroCaptionChosen(chosen.title)
      : gotyCopy.heroCaptionEmpty;
  const guessers = state ? state.profiles.filter(profile => state.bolaoVotes.some(vote => vote.user_id === profile.id)) : [];
  return { main, chosen, winner, caption, guessers };
}

export function gotyProgressLine(input: {
  phase: GotyPhase;
  progress: Pick<GotyBolaoProgress, 'answered' | 'missingCategoryIds'>;
  confirmedAt: string | null;
  me: Pick<GotyLeaderboardEntry, 'hitGoty'> | null;
  announced: number;
}): string | null {
  const { phase, progress, confirmedAt, me, announced } = input;
  const missing = progress.missingCategoryIds.length;
  if (announced > 0 && me) return me.hitGoty ? gotyCopy.hitMainCategory : null;
  if (confirmedAt) return gotyCopy.confirmedAt(formatGotyDeadline(confirmedAt));
  if (phase === 'open') {
    if (progress.answered === 0) return gotyCopy.guessIntro;
    return missing ? gotyCopy.missingCategories(missing) : gotyCopy.allGuessed;
  }
  if (phase === 'upcoming') return gotyCopy.votingNotOpenYet;
  return announced ? gotyCopy.noGuessesGiven : gotyCopy.awaitingWinners;
}

export const GOTY_EVENT_STATUS_OPTIONS: ReadonlyArray<{ value: GotyEventStatus; label: string; description: string }> = (
  ['open', 'locked', 'results_published'] as const
).map(value => ({ value, label: gotyEventStatusLabels[value].label, description: gotyEventStatusLabels[value].description }));

export const GOTY_BALLOT_FILTER_OPTIONS: ReadonlyArray<{ id: GotyBallotFilter; label: string }> = (
  ['all', 'pending', 'answered', ...gotyCategorySectionOrder] as const
).map(id => ({ id, label: gotyBallotFilterLabels[id] }));

export function normalizeSearchText(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

export function categoryMatchesSearch(category: GotyCategory, search: string): boolean {
  const needle = normalizeSearchText(search.trim());
  if (!needle) return true;
  return [category.name, category.name_pt, ...category.nominees.map(nominee => nominee.title)].some(text =>
    normalizeSearchText(text).includes(needle),
  );
}

export function filterBallotCategories(
  categories: readonly GotyCategory[],
  answeredCategoryIds: ReadonlySet<string> | ReadonlyMap<string, unknown>,
  filter: GotyBallotFilter,
  search: string,
): GotyCategory[] {
  return categories.filter(category => {
    const answered = answeredCategoryIds.has(category.id);
    if (filter === 'pending' && answered) return false;
    if (filter === 'answered' && !answered) return false;
    if (filter !== 'all' && filter !== 'pending' && filter !== 'answered' && category.section !== filter) return false;
    return categoryMatchesSearch(category, search);
  });
}

export function ballotFilterCount(filter: GotyBallotFilter, categories: readonly GotyCategory[], answeredCount: number): number {
  if (filter === 'all') return categories.length;
  if (filter === 'answered') return answeredCount;
  if (filter === 'pending') return categories.length - answeredCount;
  return categories.filter(category => category.section === filter).length;
}

const pad = (value: number) => String(value).padStart(2, '0');

function parseDate(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function gotyDeadlineToInputValue(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function gotyDeadlineFromInputValue(value: string): string | null {
  return fromLocalInputValue(value);
}

export function canSaveGotyDeadline(value: string, saved: string): boolean {
  return value !== saved && gotyDeadlineFromInputValue(value) !== null;
}

export function formatDeadlineText(iso?: string | null): string {
  const date = parseDate(iso);
  if (!date) return '';
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export type GotyDeadlineParseResult = { ok: true; iso: string | null } | { ok: false; error: string };

export function parseDeadlineText(text: string): GotyDeadlineParseResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: true, iso: null };
  const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2}))?$/);
  if (!match) return { ok: false, error: gotyCopy.deadlineFormatError };
  const [, dd, mm, yyyy, hh = '23', min = '59'] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const hours = Number(hh);
  const minutes = Number(min);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) {
    return { ok: false, error: gotyCopy.deadlineInvalidError };
  }
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return { ok: false, error: gotyCopy.deadlineMissingDayError };
  }
  return { ok: true, iso: date.toISOString() };
}

export interface GotyEventPatch {
  status?: GotyEventStatus;
  votingClosesAt?: string | null;
  personalVotingOpen?: boolean;
}

export function createBolaoVote(input: {
  editionYear: number;
  userId: string;
  categoryId: string;
  nomineeId: string;
  now?: string;
}): GotyBolaoVote {
  return {
    edition_year: input.editionYear,
    user_id: input.userId,
    category_id: input.categoryId,
    nominee_id: input.nomineeId,
    updated_at: input.now ?? new Date().toISOString(),
  };
}

export function setBolaoVote(state: GotyFullState, userId: string, categoryId: string, vote: GotyBolaoVote | undefined): GotyFullState {
  return {
    ...state,
    bolaoVotes: [
      ...state.bolaoVotes.filter(item => !(item.user_id === userId && item.category_id === categoryId)),
      ...(vote ? [vote] : []),
    ],
  };
}

export function createBolaoSubmission(input: {
  editionYear: number;
  userId: string;
  confirm: boolean;
  now?: string;
}): GotyBolaoSubmission {
  const now = input.now ?? new Date().toISOString();
  return { edition_year: input.editionYear, user_id: input.userId, confirmed_at: input.confirm ? now : null, updated_at: now };
}

export function setBolaoSubmission(state: GotyFullState, userId: string, submission: GotyBolaoSubmission | undefined): GotyFullState {
  return {
    ...state,
    bolaoSubmissions: [...state.bolaoSubmissions.filter(item => item.user_id !== userId), ...(submission ? [submission] : [])],
  };
}

export function createPersonalPick(input: {
  editionYear: number;
  userId: string;
  categoryId: string;
  game: GotySearchGameResult;
  now?: string;
}): GotyPersonalPick {
  const { game } = input;
  return {
    edition_year: input.editionYear,
    user_id: input.userId,
    category_id: input.categoryId,
    game_id: game.id,
    igdb_id: game.igdb_id ?? null,
    game_title: game.title,
    game_image_url: game.image_url ?? null,
    game_release_year: game.effective_release_year ?? game.release_year ?? input.editionYear,
    game_platforms: game.platforms || [],
    game_genres: game.genres || [],
    release_eligibility: game.release_eligibility,
    updated_at: input.now ?? new Date().toISOString(),
  };
}

export function setPersonalPick(state: GotyFullState, userId: string, categoryId: string, pick: GotyPersonalPick | undefined): GotyFullState {
  return {
    ...state,
    personalPicks: [
      ...state.personalPicks.filter(item => !(item.user_id === userId && item.category_id === categoryId)),
      ...(pick ? [pick] : []),
    ],
  };
}

export function gameFromPersonalPick(pick: GotyPersonalPick): GotySearchGameResult {
  return {
    id: pick.game_id || `title:${pick.game_title}`,
    igdb_id: pick.igdb_id,
    title: pick.game_title,
    image_url: pick.game_image_url,
    release_year: pick.game_release_year,
    platforms: pick.game_platforms,
    genres: pick.game_genres,
    duration_hours: 0,
    average_rating: null,
    description: '',
    release_eligibility: pick.release_eligibility,
    effective_release_year: pick.game_release_year,
    effective_release_date: null,
    eligibility_label: '',
    is_eligible_2026: pick.release_eligibility !== 'ineligible',
  };
}

export function applyEventPatch(state: GotyFullState, patch: GotyEventPatch): GotyFullState {
  return {
    ...state,
    event: {
      ...state.event,
      status: patch.status ?? state.event.status,
      voting_closes_at: patch.votingClosesAt !== undefined ? patch.votingClosesAt : state.event.voting_closes_at,
      personal_voting_open: patch.personalVotingOpen ?? state.event.personal_voting_open,
    },
  };
}

export interface GotyWinnerChange {
  nomineeId: string | null;
  setAt: string | null;
  setBy: string | null;
}

export function gotyWinnerChangeOf(category: GotyCategory | undefined): GotyWinnerChange {
  return { nomineeId: category?.winner_nominee_id ?? null, setAt: category?.winner_set_at ?? null, setBy: category?.winner_set_by ?? null };
}

export const GOTY_EVENT_FIELDS = ['status', 'votingClosesAt', 'personalVotingOpen'] as const satisfies readonly (keyof GotyEventPatch)[];

export function gotyEventValue(event: GotyEventConfig | undefined, field: keyof GotyEventPatch): unknown {
  if (!event) return undefined;
  if (field === 'status') return event.status;
  if (field === 'votingClosesAt') return event.voting_closes_at;
  return event.personal_voting_open;
}

export function votesAreFinal({ canManage, event, categories }: GotyFullState): boolean {
  if (canManage) return false;
  const closedAt = event.status === 'open' ? Date.parse(event.voting_closes_at ?? '') : -Infinity;
  return categories.some(category => category.winner_nominee_id && Date.parse(category.winner_set_at ?? '') > closedAt);
}

export function applyGotyResults(state: GotyFullState, results: GotyResults): GotyFullState | null {
  const rows = new Map(results.categories.map(row => [row.id, row]));
  const sameEvent = GOTY_EVENT_FIELDS.every(field => gotyEventValue(state.event, field) === gotyEventValue(results.event, field));
  const onScreen = (category: GotyCategory) => {
    const row = rows.get(category.id);
    return row && (!row.winner_nominee_id || category.nominees.some(nominee => nominee.id === row.winner_nominee_id));
  };
  if (!sameEvent || rows.size !== state.categories.length || !state.categories.every(onScreen)) return null;
  return { ...state, event: results.event, categories: state.categories.map(category => ({ ...category, ...rows.get(category.id) })) };
}

export function setCategoryWinner(
  state: GotyFullState,
  categoryId: string,
  winner: GotyWinnerChange,
): GotyFullState {
  return {
    ...state,
    categories: state.categories.map(category =>
      category.id === categoryId
        ? { ...category, winner_nominee_id: winner.nomineeId, winner_set_at: winner.setAt, winner_set_by: winner.setBy }
        : category,
    ),
  };
}

export function applyCategoryWinner(
  state: GotyFullState,
  userId: string,
  categoryId: string,
  winnerNomineeId: string | null,
  now = new Date().toISOString(),
): GotyFullState {
  return setCategoryWinner(state, categoryId, {
    nomineeId: winnerNomineeId,
    setAt: winnerNomineeId ? now : null,
    setBy: winnerNomineeId ? userId : null,
  });
}

export function hasUnresolvedGameCovers(categories: readonly GotyCategory[]): boolean {
  return categories.some(category => category.nominees.some(nominee => nominee.game_query && !nominee.image_url));
}

export interface GotyCoverBatch {
  updated?: number;
  next?: number;
  remaining?: number;
}

export async function resolveCoversInBatches(options: {
  requestBatch: (offset: number) => Promise<GotyCoverBatch>;
  maxRounds?: number;
}): Promise<number> {
  const maxRounds = options.maxRounds ?? 6;
  let offset = 0;
  let updated = 0;
  for (let round = 0; round < maxRounds; round += 1) {
    const payload = await options.requestBatch(offset);
    updated += payload.updated || 0;
    offset = payload.next ?? offset;
    if (!payload.remaining) break;
  }
  return updated;
}

export interface GotyCardSummary {
  line: string;
  action: string;
  primary: boolean;
}

export function gotyCardSummary(phase: GotyPhase, answered: number | undefined, total: number): GotyCardSummary {
  const line = answered === undefined ? gotyCopy.cardFallback : gotyCopy.cardAnswered(answered, total);
  if (phase === 'open' && answered !== undefined && answered < total)
    return { line, action: answered === 0 ? gotyCopy.cardGuess : gotyCopy.cardContinue, primary: true };
  return { line, action: phase === 'results' ? gotyCopy.cardResults : gotyCopy.cardOpen, primary: false };
}

export const GOTY_WALL_TOP_GAMES = 6;

export function gotyGuessAdvanceMs(reducedMotion: boolean): number {
  return reducedMotion ? 250 : 450;
}

export function gotyGuessAdvanceTarget(
  ordered: readonly GotyCategory[],
  mine: ReadonlyMap<string, string>,
  index: number,
  categoryId: string,
  nomineeId: string,
): GotyCategory | null {
  if (mine.has(categoryId)) return null;
  return nextPendingCategory(ordered, new Map(mine).set(categoryId, nomineeId), index);
}

export function gotyPersonName(profile: Pick<Profile, 'name'> | null | undefined): string {
  return profile?.name || gotyCopy.memberFallback;
}

export function gotySharedPickCount(
  showcase: { user_id: string; picks: ReadonlyArray<{ pick: Pick<GotyPersonalPick, 'game_title'> }> },
  userId: string,
  myTitles: ReadonlySet<string>,
): number {
  if (showcase.user_id === userId) return 0;
  return new Set(showcase.picks.map(({ pick }) => titleKey(pick.game_title)).filter(title => myTitles.has(title))).size;
}
