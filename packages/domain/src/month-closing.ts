import { dayKey, daysBetween, formatDayMonth, formatMonth, lastDayOfMonth, shiftDay } from './dates';
import { monthClosingMilestoneEmoji } from './labels';
import { formatScore, ratingForScale, type RatingScale } from './ratings';
import { topReactionOf } from './retrospective';
import type { ClubComment, ClubCycle, Game, Profile, ProgressStatus } from './types';

export interface MonthClosingMember {
  profile: Profile;
  status: ProgressStatus;
  rating: number | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface MonthClosingInput {
  cycle: Pick<ClubCycle, 'month' | 'status' | 'started_at' | 'closed_at'> & { game: Game };
  next: { month: string; game: Game } | null;
  members: readonly MonthClosingMember[];
  comments: readonly ClubComment[];
}

export interface MonthClosingFinisher {
  profile: Profile;
  rating: number | null;
  finishedAt: string | null;
}

export interface MonthClosingHighlight {
  commentId: string;
  profile: Profile | null;
  body: string;
  emoji: string;
  count: number;
}

export interface MonthStoryDay {
  day: string;
  playing: number;
  comments: number;
}

export type MonthStoryMilestoneKind = 'first_finish' | 'discussion_peak' | 'closed';

export interface MonthStoryMilestone {
  kind: MonthStoryMilestoneKind;
  day: string;
  dayLabel: string;
  dayIndex: number;
  emoji: string;
  profile: Profile | null;
  text: string;
}

export interface MonthStory {
  days: MonthStoryDay[];
  firstDayLabel: string;
  lastDayLabel: string;
  peakPlaying: number;
  peakComments: number;
  milestones: MonthStoryMilestone[];
}

export interface MonthClosing {
  month: string;
  label: string;
  monthName: string;
  game: Game;
  closedAt: string | null;
  memberCount: number;
  finishers: MonthClosingFinisher[];
  stillPlaying: Profile[];
  averageRating: number | null;
  commentsCount: number;
  reactionsCount: number;
  highlight: MonthClosingHighlight | null;
  next: MonthClosingInput['next'];
  story: MonthStory;
}

export interface ClubShelfBox {
  month: string;
  shortLabel: string;
  label: string;
  game: Game | null;
  closed: boolean;
}

const MAX_STORY_DAYS = 62;
const MIN_PEAK_COMMENTS = 2;
const MIN_HIGHLIGHT_REACTIONS = 2;

function flatComments(comments: readonly ClubComment[]): ClubComment[] {
  return comments.flatMap(comment => [comment, ...flatComments(comment.replies)]);
}

function memberName(profile: Profile | null | undefined): string {
  return profile?.name?.trim().split(/\s+/)[0] || 'Membro';
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function joinNames(names: readonly string[], limit = 3): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length > limit) return `${names.slice(0, limit - 1).join(', ')} e mais ${names.length - limit + 1}`;
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

function storyRange(month: string, closedAt: string | null): string[] {
  const first = `${month}-01`;
  const closedDay = closedAt ? dayKey(closedAt) : lastDayOfMonth(month);
  const length = Math.min(MAX_STORY_DAYS, Math.max(1, daysBetween(first, closedDay) + 1));
  return Array.from({ length }, (_, index) => shiftDay(first, index));
}

function clampDay(day: string, days: readonly string[]): string {
  if (day < days[0]) return days[0];
  if (day > days[days.length - 1]) return days[days.length - 1];
  return day;
}

function isPlayingOn(member: MonthClosingMember, day: string): boolean {
  if (member.status === 'not_started' || !member.started_at) return false;
  const startDay = dayKey(member.started_at);
  if (startDay > day) return false;
  if (member.status === 'finished') {
    if (!member.finished_at) return false;
    const finishDay = dayKey(member.finished_at);
    return finishDay > day || (startDay === day && finishDay === day);
  }
  return true;
}

function compareFinishers(left: MonthClosingFinisher, right: MonthClosingFinisher): number {
  const byRating = (right.rating ?? -1) - (left.rating ?? -1);
  return byRating || memberName(left.profile).localeCompare(memberName(right.profile), 'pt-BR');
}

function highlightOf(comments: readonly ClubComment[]): MonthClosingHighlight | null {
  let best: MonthClosingHighlight | null = null;
  for (const comment of [...comments].sort((left, right) => left.created_at.localeCompare(right.created_at))) {
    if (comment.spoiler) continue;
    const top = topReactionOf(comment.reactions.flatMap(reaction =>
      reaction.users.filter(user => user.id !== comment.user_id).map(() => ({ emoji: reaction.emoji }))));
    if (top && top.count >= MIN_HIGHLIGHT_REACTIONS && (!best || top.count > best.count)) {
      best = { commentId: comment.id, profile: comment.profile ?? null, body: comment.body, emoji: top.emoji, count: top.count };
    }
  }
  return best;
}

export function formatClosingScore(value: number, scale: RatingScale = 10): string {
  return formatScore(ratingForScale(value, scale));
}

export function monthClosingResult(closing: Pick<MonthClosing, 'finishers' | 'memberCount' | 'averageRating'>, scale: RatingScale = 10): string {
  const finished = `${closing.finishers.length} de ${closing.memberCount} ${closing.finishers.length === 1 ? 'terminou' : 'terminaram'}`;
  return closing.averageRating === null ? `${finished}.` : `${finished}, nota média ${formatClosingScore(closing.averageRating, scale)}.`;
}

export function monthStoryMilestoneText(milestone: MonthStoryMilestone, closing: MonthClosing, scale: RatingScale = 10): string {
  return milestone.kind === 'closed' ? `${milestone.text} ${monthClosingResult(closing, scale)}` : milestone.text;
}

export function monthClosingHighlightText(highlight: MonthClosingHighlight): string {
  return `O comentário do mês foi o de ${memberName(highlight.profile)}, com ${highlight.count} ${highlight.emoji}.`;
}

export function monthClosingStillPlayingText(profiles: readonly Profile[]): string {
  if (!profiles.length) return '';
  return `${joinNames(profiles.map(memberName))} ainda jogando`;
}

export function monthClosingNextText(next: NonNullable<MonthClosing['next']>): string {
  const month = formatMonth(next.month, { includeYear: false });
  return `${month} começa com ${next.game.title}.`;
}

export function monthClosingSubtitle(closing: Pick<MonthClosing, 'label'>): string {
  return closing.label;
}

function buildStory(input: MonthClosingInput, finishers: readonly MonthClosingFinisher[]): MonthStory {
  const closedDay = input.cycle.closed_at ? dayKey(input.cycle.closed_at) : lastDayOfMonth(input.cycle.month);
  const days = storyRange(input.cycle.month, input.cycle.closed_at ?? null);
  const indexOf = new Map(days.map((day, index) => [day, index]));
  const commentsByDay = new Map<string, ClubComment[]>();
  for (const comment of flatComments(input.comments)) {
    const day = clampDay(dayKey(comment.created_at), days);
    commentsByDay.set(day, [...(commentsByDay.get(day) ?? []), comment]);
  }
  const storyDays = days.map(day => ({
    day,
    playing: input.members.filter(member => isPlayingOn(member, day)).length,
    comments: commentsByDay.get(day)?.length ?? 0,
  }));
  const milestone = (kind: MonthStoryMilestoneKind, day: string, profile: Profile | null, text: string): MonthStoryMilestone => {
    const clamped = clampDay(day, days);
    return { kind, day, dayLabel: formatDayMonth(day), dayIndex: indexOf.get(clamped) ?? 0, emoji: monthClosingMilestoneEmoji[kind], profile, text };
  };
  const milestones: MonthStoryMilestone[] = [];

  const timedFinishers = finishers
    .filter(finisher => finisher.finishedAt && dayKey(finisher.finishedAt) >= days[0])
    .sort((left, right) => left.finishedAt!.localeCompare(right.finishedAt!));
  const first = timedFinishers[0];
  if (first) {
    const member = input.members.find(item => item.profile.id === first.profile.id);
    const finishDay = dayKey(first.finishedAt!);
    const memberStartDay = member?.started_at ? dayKey(member.started_at) : null;
    const startedInCycle = memberStartDay !== null && memberStartDay >= days[0];
    const startDay = startedInCycle ? memberStartDay : days[0];
    const span = Math.max(0, daysBetween(startDay, finishDay));
    const name = memberName(first.profile);
    const text = span === 0
      ? (startedInCycle ? `${name} terminou primeiro, no mesmo dia em que começou.` : `${name} terminou primeiro.`)
      : `${name} terminou primeiro, em ${plural(span, 'dia', 'dias')}.`;
    milestones.push(milestone('first_finish', finishDay, first.profile, text));
  }

  const peak = storyDays.reduce<MonthStoryDay | null>((best, day) => (!best || day.comments > best.comments ? day : best), null);
  if (peak && peak.comments >= MIN_PEAK_COMMENTS) {
    const opener = [...(commentsByDay.get(peak.day) ?? [])].sort((left, right) => left.created_at.localeCompare(right.created_at))[0];
    milestones.push(milestone('discussion_peak', peak.day, opener?.profile ?? null, `Pico da discussão: ${peak.comments} comentários em um dia.`));
  }

  if (input.cycle.status === 'closed') {
    milestones.push(milestone('closed', closedDay, null, 'Mês fechado.'));
  }

  milestones.sort((left, right) => left.dayIndex - right.dayIndex);
  return {
    days: storyDays,
    firstDayLabel: formatDayMonth(days[0]),
    lastDayLabel: formatDayMonth(days[days.length - 1]),
    peakPlaying: Math.max(0, ...storyDays.map(day => day.playing)),
    peakComments: Math.max(0, ...storyDays.map(day => day.comments)),
    milestones,
  };
}

export function buildMonthClosing(input: MonthClosingInput): MonthClosing {
  const finishers = input.members
    .filter(member => member.status === 'finished')
    .map(member => ({ profile: member.profile, rating: member.rating, finishedAt: member.finished_at }))
    .sort(compareFinishers);
  const ratings = finishers.flatMap(finisher => finisher.rating === null ? [] : [finisher.rating]);
  const averageRating = ratings.length ? Math.round((ratings.reduce((sum, value) => sum + value, 0) / ratings.length) * 100) / 100 : null;
  const comments = flatComments(input.comments);
  const memberCount = input.members.length;
  return {
    month: input.cycle.month,
    label: formatMonth(input.cycle.month),
    monthName: formatMonth(input.cycle.month, { includeYear: false }),
    game: input.cycle.game,
    closedAt: input.cycle.closed_at ?? null,
    memberCount,
    finishers,
    stillPlaying: input.members.filter(member => member.status === 'started').map(member => member.profile),
    averageRating,
    commentsCount: comments.length,
    reactionsCount: comments.reduce((sum, comment) => sum + comment.reactions.reduce((count, reaction) => count + reaction.users.length, 0), 0),
    highlight: highlightOf(comments),
    next: input.next,
    story: buildStory(input, finishers),
  };
}

export function buildClubShelf(cycles: readonly ClubCycle[]): ClubShelfBox[] {
  return [...cycles]
    .sort((left, right) => left.month.localeCompare(right.month))
    .map(cycle => ({
      month: cycle.month,
      shortLabel: formatMonth(cycle.month, { includeYear: false, capitalize: false }).slice(0, 3),
      label: formatMonth(cycle.month),
      game: cycle.game ?? null,
      closed: cycle.status === 'closed',
    }));
}

export function isClosedCycle(cycles: readonly ClubCycle[], month: string): boolean {
  return cycles.some(cycle => cycle.month === month && cycle.status === 'closed');
}
