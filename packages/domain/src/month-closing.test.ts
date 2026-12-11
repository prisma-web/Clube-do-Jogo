import assert from 'node:assert/strict';
import test from 'node:test';
import { dayKey, daysBetween, formatDayMonth, lastDayOfMonth, shiftDay } from './dates';
import { demoClosedCycles, demoClubCycles, demoCommentsFor, demoGames, demoProfiles } from './demo';
import {
  buildClubShelf,
  buildMonthClosing,
  isClosedCycle,
  joinNames,
  monthClosingHighlightText,
  monthClosingNextText,
  monthClosingResult,
  monthClosingStillPlayingText,
  monthClosingSubtitle,
  monthStoryMilestoneText,
  type MonthClosingInput,
  type MonthClosingMember,
} from './month-closing';
import type { ClubComment, Profile } from './types';

const people: Profile[] = ['Ana Souza', 'Bruno Lima', 'Carla Dias', 'Davi Melo'].map((name, index) => ({ id: `p${index}`, name, avatar_url: null }));
const [ana, bruno, carla, davi] = people;
const game = demoGames.find(item => item.id === 'outer-wilds')!;
const at = (day: number, hour = 15) => `2026-10-${String(day).padStart(2, '0')}T${String(hour + 3).padStart(2, '0')}:00:00.000Z`;

function member(profile: Profile, status: MonthClosingMember['status'], rating: number | null, started: number | null, finished: number | null): MonthClosingMember {
  return { profile, status, rating, started_at: started === null ? null : at(started), finished_at: finished === null ? null : at(finished) };
}

function comment(id: string, author: Profile, day: number, reactions: Array<[string, Profile[]]> = [], replies: ClubComment[] = []): ClubComment {
  return {
    id, user_id: author.id, game_id: game.id, club_month: '2026-10', parent_id: null, spoiler: null, body: `corpo ${id}`, created_at: at(day), updated_at: at(day), profile: author,
    reactions: reactions.map(([emoji, users]) => ({ emoji, users, reactedByMe: false })), replies,
  };
}

function input(overrides: Partial<MonthClosingInput> = {}): MonthClosingInput {
  return {
    cycle: { month: '2026-10', status: 'closed', started_at: at(1), closed_at: '2026-11-01T02:00:00.000Z', game },
    next: { month: '2026-11', game: demoGames[0] },
    members: [
      member(ana, 'finished', 10, 1, 9),
      member(bruno, 'finished', 8, 3, 20),
      member(carla, 'started', null, 5, null),
      member(davi, 'not_started', null, null, null),
    ],
    comments: [
      comment('c1', ana, 4, [['🔥', [bruno]]]),
      comment('c2', bruno, 12, [['🤯', [ana, carla, davi]], ['😂', [ana]]], [comment('r1', carla, 12), comment('r2', ana, 12)]),
      comment('c3', davi, 31),
    ],
    ...overrides,
  };
}

test('club-timezone day helpers walk the calendar', () => {
  assert.equal(dayKey('2026-11-01T02:00:00.000Z'), '2026-10-31');
  assert.equal(dayKey('2026-11-01T03:00:00.000Z'), '2026-11-01');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-10-01', '2026-10-31'), 30);
  assert.equal(lastDayOfMonth('2028-02'), '2028-02-29');
  assert.equal(formatDayMonth('2026-10-09'), '9 out');
});

test('summarises who finished, the club rating and the comment of the month', () => {
  const closing = buildMonthClosing(input());
  assert.equal(closing.label, 'Outubro de 2026');
  assert.equal(closing.memberCount, 4);
  assert.deepEqual(closing.finishers.map(item => [item.profile.id, item.rating]), [['p0', 10], ['p1', 8]]);
  assert.deepEqual(closing.stillPlaying.map(profile => profile.id), ['p2']);
  assert.equal(closing.averageRating, 9);
  assert.equal(closing.commentsCount, 5);
  assert.equal(closing.reactionsCount, 5);
  assert.deepEqual(closing.highlight, { commentId: 'c2', profile: bruno, body: 'corpo c2', emoji: '🤯', count: 3 });
  assert.equal(monthClosingResult(closing), '2 de 4 terminaram, nota média 9,0.');
  assert.equal(monthClosingHighlightText(closing.highlight!), 'O comentário do mês foi o de Bruno, com 3 🤯.');
  assert.equal(monthClosingStillPlayingText(closing.stillPlaying), 'Carla ainda jogando');
  assert.equal(monthClosingNextText(closing.next!), 'Novembro começa com Hades.');
  assert.equal(monthClosingSubtitle(closing), 'Outubro de 2026');
});

test('tells the month as a day-by-day story with its milestones', () => {
  const closing = buildMonthClosing(input());
  const { story } = closing;
  assert.equal(story.days.length, 31);
  assert.equal(story.firstDayLabel, '1 out');
  assert.equal(story.lastDayLabel, '31 out');
  const playing = (day: number) => story.days[day - 1].playing;
  assert.deepEqual([playing(1), playing(3), playing(5), playing(9), playing(20), playing(31)], [1, 2, 3, 2, 1, 1]);
  assert.equal(story.days[11].comments, 3);
  assert.equal(story.peakComments, 3);
  assert.equal(story.peakPlaying, 3);
  assert.deepEqual(story.milestones.map(item => [item.kind, item.dayLabel, item.dayIndex, item.profile?.id ?? null, item.text]), [
    ['first_finish', '9 out', 8, 'p0', 'Ana terminou primeiro, em 8 dias.'],
    ['discussion_peak', '12 out', 11, 'p1', 'Pico da discussão: 3 comentários em um dia.'],
    ['closed', '31 out', 30, null, 'Mês fechado.'],
  ]);
  assert.equal(monthStoryMilestoneText(story.milestones[2], closing), 'Mês fechado. 2 de 4 terminaram, nota média 9,0.');
  assert.equal(monthStoryMilestoneText(story.milestones[2], closing, 5), 'Mês fechado. 2 de 4 terminaram, nota média 4,5.');
  assert.equal(monthStoryMilestoneText(story.milestones[0], closing, 5), 'Ana terminou primeiro, em 8 dias.');
});

test('a quiet month still closes without inventing milestones', () => {
  const closing = buildMonthClosing(input({
    members: [member(ana, 'started', null, 2, null), member(bruno, 'not_started', null, null, null)],
    comments: [comment('c1', ana, 3)],
    next: null,
  }));
  assert.equal(closing.averageRating, null);
  assert.equal(closing.highlight, null);
  assert.equal(monthClosingResult(closing), '0 de 2 terminaram.');
  assert.deepEqual(closing.story.milestones.map(item => item.kind), ['closed']);
});

test('finishing before the cycle or on the first day is read from the cycle start', () => {
  const closing = buildMonthClosing(input({
    members: [
      { profile: ana, status: 'finished', rating: 7, started_at: '2026-08-10T15:00:00.000Z', finished_at: '2026-09-02T15:00:00.000Z' },
      member(bruno, 'finished', null, 6, 6),
    ],
    comments: [],
  }));
  assert.equal(closing.story.milestones[0].text, 'Bruno terminou primeiro, no mesmo dia em que começou.');
  assert.equal(closing.story.days[0].playing, 0);
  assert.equal(closing.story.days[5].playing, 1);
  assert.equal(closing.story.days[6].playing, 0);
});

test('does not claim same-day finish when started before the cycle or without a start date', () => {
  const fromPrior = buildMonthClosing(input({
    members: [{ profile: ana, status: 'finished', rating: 9, started_at: '2026-09-25T15:00:00.000Z', finished_at: at(1) }],
    comments: [],
  }));
  assert.equal(fromPrior.story.milestones[0].text, 'Ana terminou primeiro.');

  const noStart = buildMonthClosing(input({
    members: [{ profile: ana, status: 'finished', rating: 9, started_at: null, finished_at: at(1) }],
    comments: [],
  }));
  assert.equal(noStart.story.milestones[0].text, 'Ana terminou primeiro.');
});

test('preserves precision across 10-point and 5-point club rating averages', () => {
  const closing = buildMonthClosing(input({
    members: [
      member(ana, 'finished', 8, 1, 5),
      member(bruno, 'finished', 8, 1, 6),
      member(carla, 'finished', 7, 1, 7),
    ],
    comments: [],
  }));
  assert.equal(monthClosingResult(closing, 10), '3 de 3 terminaram, nota média 7,7.');
  assert.equal(monthClosingResult(closing, 5), '3 de 3 terminaram, nota média 3,8.');
});

test('shows the real closing date label when a cycle runs past 62 days', () => {
  const closing = buildMonthClosing(input({
    cycle: { month: '2026-10', status: 'closed', started_at: at(1), closed_at: '2026-12-15T18:00:00.000Z', game },
    members: [],
    comments: [],
  }));
  assert.equal(closing.story.days.length, 62);
  const closedMilestone = closing.story.milestones.find(item => item.kind === 'closed');
  assert.equal(closedMilestone?.dayLabel, '15 dez');
  assert.equal(closedMilestone?.dayIndex, 61);
});

test('ignores author self-reactions and single reactions for the comment of the month', () => {
  const closing = buildMonthClosing(input({
    comments: [
      comment('self', ana, 4, [['🔥', [ana, bruno]]]),
      comment('solo', bruno, 5, [['👏', [ana]]]),
    ],
  }));
  assert.equal(closing.highlight, null);
});

test('a comment written after closing lands on the last day of the story', () => {
  const { story } = buildMonthClosing(input({ comments: [comment('late', ana, 31), { ...comment('later', bruno, 1), created_at: '2026-11-04T15:00:00.000Z' }] }));
  assert.equal(story.days[30].comments, 2);
});

test('joins member names the way a sentence does', () => {
  assert.equal(joinNames(['Ana']), 'Ana');
  assert.equal(joinNames(['Ana', 'Bruno']), 'Ana e Bruno');
  assert.equal(joinNames(['Ana', 'Bruno', 'Carla']), 'Ana, Bruno e Carla');
  assert.equal(joinNames(['Ana', 'Bruno', 'Carla', 'Davi']), 'Ana, Bruno e mais 2');
});

test('the shelf lists every cycle in order and marks the closed ones', () => {
  const cycles = [
    { month: '2026-11', game_id: 'hades', status: 'active' as const, game: demoGames[0] },
    { month: '2026-09', game_id: 'celeste', status: 'closed' as const, game: null },
    { month: '2026-10', game_id: 'outer-wilds', status: 'closed' as const, game },
  ];
  assert.deepEqual(buildClubShelf(cycles).map(box => [box.month, box.shortLabel, box.closed, box.game?.id ?? null]), [
    ['2026-09', 'set', true, null],
    ['2026-10', 'out', true, 'outer-wilds'],
    ['2026-11', 'nov', false, 'hades'],
  ]);
  assert.equal(isClosedCycle(cycles, '2026-10'), true);
  assert.equal(isClosedCycle(cycles, '2026-11'), false);
});

test('the demo club has one active month and its two closed months, one game each', () => {
  const cycles = demoClubCycles('2026-11');
  assert.deepEqual(cycles.map(cycle => [cycle.month, cycle.status, cycle.game?.id]), [
    ['2026-11', 'active', 'hades'],
    ['2026-10', 'closed', 'outer-wilds'],
    ['2026-09', 'closed', 'celeste'],
  ]);
  assert.deepEqual(buildClubShelf(cycles).filter(box => box.closed).map(box => box.game?.id), ['celeste', 'outer-wilds']);
});

test('demo mode has two closed months with their own story', () => {
  const closed = demoClosedCycles('2026-11');
  assert.deepEqual(closed.map(cycle => [cycle.month, cycle.gameId]), [['2026-10', 'outer-wilds'], ['2026-09', 'celeste']]);
  for (const cycle of closed) {
    const closing = buildMonthClosing({
      cycle: { month: cycle.month, status: 'closed', started_at: cycle.startedAt, closed_at: cycle.closedAt, game: demoGames.find(item => item.id === cycle.gameId)! },
      next: null,
      members: cycle.progress.map(row => ({ profile: row.profile!, status: row.status, rating: row.rating, started_at: row.started_at, finished_at: row.finished_at })),
      comments: cycle.comments,
    });
    assert.equal(closing.memberCount, demoProfiles.length);
    assert.ok(closing.finishers.length >= 3);
    assert.ok(closing.highlight);
    assert.deepEqual(closing.story.milestones.map(item => item.kind), ['first_finish', 'discussion_peak', 'closed']);
    assert.equal(closing.story.days.length, Number(lastDayOfMonth(cycle.month).slice(8)));
  }
  assert.equal(demoCommentsFor('celeste', '1999-01').length, 0);
  assert.ok(demoCommentsFor('hades', '2026-11').length > 0);
});

test('a spoiler comment is never quoted as the comment of the month', () => {
  const spoiler = { ...comment('c9', ana, 14, [['🔥', [bruno, carla, davi]]]), spoiler: { hint: null } };
  const closing = buildMonthClosing(input({ comments: [comment('c1', bruno, 3, [['🤯', [ana, carla]]]), spoiler] }));
  assert.equal(closing.highlight?.commentId, 'c1');
});
