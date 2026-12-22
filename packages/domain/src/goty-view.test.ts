import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCategoryWinner,
  gotyCardSummary,
  applyEventPatch,
  ballotFilterCount,
  categoryMatchesSearch,
  coverIndex,
  createBolaoSubmission,
  createBolaoVote,
  createPersonalPick,
  filterBallotCategories,
  formatDeadlineText,
  gameFromPersonalPick,
  GOTY_BALLOT_FILTER_OPTIONS,
  GOTY_EVENT_STATUS_OPTIONS,
  GOTY_MAIN_CATEGORY,
  GOTY_SECTIONS,
  canSaveGotyDeadline,
  gotyDeadlineFromInputValue,
  gotyDeadlineToInputValue,
  gotyHeroView,
  gotyLeaderboard,
  gotyPhase,
  gotyProgressLine,
  gotyTiming,
  gotyVerdict,
  gotyVerdictLabel,
  hasUnresolvedGameCovers,
  monogram,
  myBolaoPicks,
  nextPendingCategory,
  GOTY_WALL_TOP_GAMES,
  gotyGuessAdvanceMs,
  gotyGuessAdvanceTarget,
  gotyPersonName,
  gotySharedPickCount,
  searchGotyCuratedCatalog,
  normalizeSearchText,
  orderedCategories,
  parseDeadlineText,
  pickMetaLine,
  resolveCoversInBatches,
  sectionLabel,
  setBolaoSubmission,
  setBolaoVote,
  setCategoryWinner,
  setPersonalPick,
  titleKey,
} from './goty-view';
import { composeDateTime } from './when';
import type { GotyCategory, GotyEventConfig, GotyFullState } from './goty';
import { GOTY_2026_CURATED_CATALOG } from './goty-catalog-2026';
import { GOTY_2026_OFFICIAL_CATEGORIES } from './goty-categories-2026';
import { GOTY_2026_DEFAULT_EVENT } from './goty-data-2026';
import { createDemoGotyState } from './goty-demo';
import { gotyCategorySectionLabels, gotyCopy } from './labels';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute, 0, 0);
const clock = (hour: number, minute: number) => at(1, hour, minute).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

const opens = at(1, 9);
const closes = at(10, 20, 30);
const openEvent: GotyEventConfig = {
  ...GOTY_2026_DEFAULT_EVENT,
  status: 'open',
  voting_opens_at: opens.toISOString(),
  voting_closes_at: closes.toISOString(),
};

test('gotyPhase follows status and the open and close instants', () => {
  assert.equal(gotyPhase(openEvent, at(1, 8, 59)), 'upcoming');
  assert.equal(gotyPhase(openEvent, opens), 'open');
  assert.equal(gotyPhase(openEvent, closes), 'open');
  assert.equal(gotyPhase(openEvent, new Date(closes.getTime() + 1)), 'closed');
  assert.equal(gotyPhase({ ...openEvent, status: 'locked' }, at(5, 12)), 'closed');
  assert.equal(gotyPhase({ ...openEvent, status: 'locked' }, at(1, 8)), 'closed');
  assert.equal(gotyPhase({ ...openEvent, status: 'results_published' }, at(1, 8)), 'results');
  assert.equal(gotyPhase({ ...openEvent, voting_opens_at: null, voting_closes_at: null }, at(5, 12)), 'open');
});

test('gotyTiming words every phase', () => {
  assert.equal(gotyTiming({ ...openEvent, status: 'results_published' }, at(5, 12)), 'Resultados publicados');
  assert.equal(gotyTiming({ ...openEvent, status: 'locked' }, at(5, 12)), 'Palpites encerrados');
  assert.equal(gotyTiming(openEvent, at(11, 12)), 'Palpites encerrados');
  assert.match(gotyTiming(openEvent, at(1, 8)), /^Palpites abrem em 1 de dez/);
  assert.equal(gotyTiming({ ...openEvent, voting_closes_at: null }, at(5, 12)), 'Palpites abertos');
  assert.equal(gotyTiming(openEvent, at(5, 23)), 'Palpites fecham em 5 dias');
  assert.equal(gotyTiming(openEvent, at(8, 0, 1)), 'Palpites fecham em 2 dias');
  assert.equal(gotyTiming(openEvent, at(9, 12)), `Palpites fecham amanhã, ${clock(20, 30)}`);
  assert.equal(gotyTiming(openEvent, at(10, 8)), `Palpites fecham hoje, ${clock(20, 30)}`);
});

test('sections come from one table shared with the labels', () => {
  assert.deepEqual(
    GOTY_SECTIONS.map(section => section.id),
    ['main', 'craft', 'genre', 'community_esports'],
  );
  for (const section of GOTY_SECTIONS) {
    assert.equal(section.label, gotyCategorySectionLabels[section.id]);
    assert.equal(sectionLabel(section.id), section.label);
  }
});

function category(id: string, section: GotyCategory['section'], displayOrder: number, extra: Partial<GotyCategory> = {}): GotyCategory {
  return {
    id,
    edition_year: 2026,
    slug: id,
    name: `Name ${id}`,
    name_pt: `Nome ${id}`,
    description: '',
    section,
    display_order: displayOrder,
    winner_nominee_id: null,
    winner_set_at: null,
    winner_set_by: null,
    nominees: [],
    ...extra,
  };
}

test('orderedCategories sorts by section order then display_order', () => {
  const input = [
    category('e1', 'community_esports', 1),
    category('g2', 'genre', 2),
    category('m2', 'main', 5),
    category('c1', 'craft', 9),
    category('g1', 'genre', 1),
    category('m1', 'main', 1),
  ];
  assert.deepEqual(
    orderedCategories(input).map(item => item.id),
    ['m1', 'm2', 'c1', 'g1', 'g2', 'e1'],
  );
  const official = orderedCategories(GOTY_2026_OFFICIAL_CATEGORIES);
  assert.equal(official.length, GOTY_2026_OFFICIAL_CATEGORIES.length);
  assert.equal(official[0].section, 'main');
});

test('coverIndex finds covers by id, by case-insensitive title and falls back to the game itself', () => {
  const nominee = (id: string, title: string, image: string | null, gameId: string | null, kind: 'game' | 'person' = 'game') => ({
    id,
    category_id: 'c',
    slug: id,
    title,
    subtitle: null,
    nominee_kind: kind,
    game_query: null,
    igdb_id: null,
    game_id: gameId,
    image_url: image,
    display_order: 0,
  });
  const lookup = coverIndex([
    category('c', 'main', 1, {
      nominees: [
        nominee('a', '  Hades II ', 'https://img/hades.jpg', 'game-1'),
        nominee('b', 'No Cover', null, 'game-2'),
        nominee('c', 'Some Director', 'https://img/person.jpg', 'game-3', 'person'),
      ],
    }),
  ]);
  assert.equal(lookup({ game_id: 'game-1' }), 'https://img/hades.jpg');
  assert.equal(lookup({ title: 'hades ii' }), 'https://img/hades.jpg');
  assert.equal(lookup({ game_title: 'HADES II' }), 'https://img/hades.jpg');
  assert.equal(lookup({ game_id: 'game-9', title: 'Hades II' }), 'https://img/hades.jpg');
  assert.equal(lookup({ image_url: 'https://own/a.jpg', title: 'Hades II' }), 'https://own/a.jpg');
  assert.equal(lookup({ game_image_url: 'https://own/b.jpg', title: 'Hades II' }), 'https://own/b.jpg');
  assert.equal(lookup({ game_id: 'game-2', title: 'No Cover' }), null);
  assert.equal(lookup({ game_id: 'game-3', title: 'Some Director' }), null);
  assert.equal(lookup({}), null);
  assert.equal(titleKey('  Éter '), 'éter');
});

test('verdict compares the guess with the announced winner', () => {
  const open = category('x', 'main', 1);
  const done = category('y', 'main', 1, { winner_nominee_id: 'n1' });
  assert.equal(gotyVerdict(open, 'n1'), null);
  assert.equal(gotyVerdict(done, null), null);
  assert.equal(gotyVerdict(done, undefined), null);
  assert.equal(gotyVerdict(done, 'n1'), 'hit');
  assert.equal(gotyVerdict(done, 'n2'), 'miss');
  assert.equal(gotyVerdictLabel('hit'), 'Acertou');
  assert.equal(gotyVerdictLabel('miss'), 'Errou');
});

test('nextPendingCategory wraps around and returns null when everything is answered', () => {
  const ordered = [category('a', 'main', 1), category('b', 'main', 2), category('c', 'main', 3)];
  const answered = new Map([['b', 'n']]);
  assert.equal(nextPendingCategory(ordered, answered, -1)?.id, 'a');
  assert.equal(nextPendingCategory(ordered, answered, 0)?.id, 'c');
  assert.equal(nextPendingCategory(ordered, answered, 2)?.id, 'a');
  assert.equal(nextPendingCategory(ordered, new Set(['a', 'b', 'c']), 1), null);
  assert.equal(nextPendingCategory([], answered, -1), null);
  assert.equal(nextPendingCategory(ordered, new Map([['a', 'n'], ['b', 'n']]), 0)?.id, 'c');
});

function freshState(): GotyFullState {
  return createDemoGotyState();
}

test('myBolaoPicks keeps only the user votes and gotyLeaderboard ranks the demo state', () => {
  const state = freshState();
  const member = state.profiles[1];
  const picks = myBolaoPicks(state.bolaoVotes, member.id);
  assert.equal(picks.size, state.categories.length);
  assert.equal(myBolaoPicks(state.bolaoVotes, 'nobody').size, 0);
  const board = gotyLeaderboard(state);
  assert.ok(board.length > 0);
  assert.equal(board[0].rank, 1);
});

test('gotyHeroView resolves the main category, my guess, the winner and the caption', () => {
  const state = freshState();
  const member = state.profiles[1];
  const empty = gotyHeroView(undefined, member.id);
  assert.equal(empty.main, null);
  assert.equal(empty.caption, 'Jogo do Ano: sem palpite');
  assert.deepEqual(empty.guessers, []);

  const noVote = gotyHeroView({ ...state, bolaoVotes: [] }, member.id);
  assert.equal(noVote.main?.slug, GOTY_MAIN_CATEGORY);
  assert.equal(noVote.caption, 'Jogo do Ano: sem palpite');
  assert.deepEqual(noVote.guessers, []);

  const voted = gotyHeroView(state, member.id);
  assert.ok(voted.chosen);
  assert.equal(voted.caption, `Seu Jogo do Ano: ${voted.chosen.title}`);
  assert.ok(voted.guessers.length > 0);

  assert.ok(voted.main);
  const main = voted.main;
  const decided = gotyHeroView(applyCategoryWinner(state, 'admin', main.id, main.nominees[0].id), member.id);
  assert.equal(decided.caption, `Jogo do Ano: ${main.nominees[0].title}`);
});

test('gotyProgressLine covers every branch', () => {
  const base = {
    phase: 'open' as const,
    progress: { answered: 0, missingCategoryIds: ['a', 'b'] },
    confirmedAt: null,
    me: null,
    announced: 0,
  };
  assert.equal(gotyProgressLine(base), 'Um palpite por categoria. Cada um fica salvo na hora.');
  assert.equal(gotyProgressLine({ ...base, progress: { answered: 1, missingCategoryIds: ['a'] } }), 'Falta 1 categoria');
  assert.equal(gotyProgressLine({ ...base, progress: { answered: 1, missingCategoryIds: ['a', 'b', 'c'] } }), 'Faltam 3 categorias');
  assert.equal(gotyProgressLine({ ...base, progress: { answered: 5, missingCategoryIds: [] } }), 'Todas as categorias têm palpite');
  assert.equal(gotyProgressLine({ ...base, phase: 'upcoming' }), 'Os palpites ainda não abriram');
  assert.equal(gotyProgressLine({ ...base, phase: 'closed' }), 'Aguardando os vencedores');
  assert.equal(gotyProgressLine({ ...base, phase: 'closed', announced: 2 }), 'Você não deu palpites');
  assert.match(gotyProgressLine({ ...base, confirmedAt: at(3, 10).toISOString() }) ?? '', /^Confirmado em 3 de dez/);
  assert.equal(gotyProgressLine({ ...base, announced: 3, me: { hitGoty: true } }), 'Você acertou o Jogo do Ano');
  assert.equal(gotyProgressLine({ ...base, announced: 3, me: { hitGoty: false } }), null);
});

test('event status and ballot filter options come from the labels', () => {
  assert.deepEqual(GOTY_EVENT_STATUS_OPTIONS, [
    { value: 'open', label: 'Aberto', description: 'Aceita votos' },
    { value: 'locked', label: 'Encerrado', description: 'Bloqueia edição' },
    { value: 'results_published', label: 'Apurado', description: 'Resultados finais' },
  ]);
  assert.deepEqual(
    GOTY_BALLOT_FILTER_OPTIONS.map(option => option.label),
    ['Todas', 'Pendentes', 'Respondidas', 'Principais', 'Arte e técnica', 'Gêneros', 'Comunidade e esports'],
  );
});

test('search folds accents and case and looks at names and nominee titles', () => {
  assert.equal(normalizeSearchText('Ação Épica'), 'acao epica');
  const withNominee = category('c', 'main', 1, {
    name: 'Best Narrative',
    name_pt: 'Melhor Narrativa',
    nominees: [
      {
        id: 'n',
        category_id: 'c',
        slug: 'n',
        title: 'Clair Obscur',
        subtitle: 'Expedição 33',
        nominee_kind: 'game',
        game_query: null,
        igdb_id: null,
        game_id: null,
        image_url: null,
        display_order: 1,
      },
    ],
  });
  assert.equal(categoryMatchesSearch(withNominee, ''), true);
  assert.equal(categoryMatchesSearch(withNominee, '   '), true);
  assert.equal(categoryMatchesSearch(withNominee, ' NARRATIVA '), true);
  assert.equal(categoryMatchesSearch(withNominee, 'narrativá'), true);
  assert.equal(categoryMatchesSearch(withNominee, 'best narr'), true);
  assert.equal(categoryMatchesSearch(withNominee, 'obscur'), true);
  assert.equal(categoryMatchesSearch(withNominee, 'expedicao'), false);
  assert.equal(categoryMatchesSearch(withNominee, 'zelda'), false);
});

test('ballot filters split pending, answered and sections, with search on top', () => {
  const categories = [
    category('a', 'main', 1, { name: 'Alpha', name_pt: 'Alfa' }),
    category('b', 'craft', 1, { name: 'Beta', name_pt: 'Arte visual' }),
    category('c', 'craft', 2, { name: 'Gamma', name_pt: 'Música' }),
    category('d', 'genre', 1, { name: 'Delta', name_pt: 'Ação' }),
  ];
  const answered = new Set(['a', 'c']);
  const ids = (filter: Parameters<typeof filterBallotCategories>[2], search = '') =>
    filterBallotCategories(categories, answered, filter, search).map(item => item.id);
  assert.deepEqual(ids('all'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids('pending'), ['b', 'd']);
  assert.deepEqual(ids('answered'), ['a', 'c']);
  assert.deepEqual(ids('craft'), ['b', 'c']);
  assert.deepEqual(ids('community_esports'), []);
  assert.deepEqual(ids('all', 'acao'), ['d']);
  assert.deepEqual(ids('pending', 'acao'), ['d']);
  assert.deepEqual(ids('answered', 'acao'), []);
  assert.deepEqual(ids('craft', 'MUSICA'), ['c']);
  assert.deepEqual(filterBallotCategories(categories, new Map([['b', 1]]), 'answered', ''), [categories[1]]);

  assert.equal(ballotFilterCount('all', categories, 2), 4);
  assert.equal(ballotFilterCount('answered', categories, 2), 2);
  assert.equal(ballotFilterCount('pending', categories, 2), 2);
  assert.equal(ballotFilterCount('craft', categories, 2), 2);
  assert.equal(ballotFilterCount('main', categories, 2), 1);
});

test('deadline input values round trip in local time and reject garbage', () => {
  const iso = at(10, 20, 5).toISOString();
  assert.equal(gotyDeadlineToInputValue(iso), '2026-12-10T20:05');
  assert.equal(gotyDeadlineToInputValue(null), '');
  assert.equal(gotyDeadlineToInputValue(undefined), '');
  assert.equal(gotyDeadlineToInputValue('not a date'), '');
  assert.equal(gotyDeadlineFromInputValue('2026-12-10T20:05'), iso);
  assert.equal(gotyDeadlineFromInputValue(''), null);
  assert.equal(gotyDeadlineFromInputValue('nope'), null);
  assert.equal(formatDeadlineText(iso), '10/12/2026 20:05');
  assert.equal(formatDeadlineText(null), '');
});

test('a typed deadline time becomes the deadline only once it is a whole time', () => {
  const deadline = (time: string) => gotyDeadlineFromInputValue(composeDateTime('2026-12-10', time));
  assert.equal(deadline('20:05'), at(10, 20, 5).toISOString());
  assert.equal(deadline('2005'), at(10, 20, 5).toISOString());
  assert.equal(deadline('7:5'), null);
  assert.equal(deadline('7:'), null);
  assert.equal(deadline('19:3'), null);
  assert.equal(deadline('24:00'), null);
  assert.equal(deadline(''), null);
  assert.equal(canSaveGotyDeadline(composeDateTime('2026-12-10', '19:3'), ''), false);
  assert.equal(canSaveGotyDeadline(composeDateTime('2026-12-10', '19:30'), ''), true);
  assert.equal(canSaveGotyDeadline('2026-12-10T19:30', '2026-12-10T19:30'), false);
  assert.equal(canSaveGotyDeadline('', '2026-12-10T19:30'), false);
});

test('parseDeadlineText accepts DD/MM/AAAA with optional time and explains each failure', () => {
  assert.deepEqual(parseDeadlineText('   '), { ok: true, iso: null });
  assert.deepEqual(parseDeadlineText('10/12/2026 20:05'), { ok: true, iso: at(10, 20, 5).toISOString() });
  assert.deepEqual(parseDeadlineText('5/12/2026'), { ok: true, iso: at(5, 23, 59).toISOString() });
  assert.deepEqual(parseDeadlineText('05/12/2026, 7:30'), { ok: true, iso: at(5, 7, 30).toISOString() });
  assert.deepEqual(parseDeadlineText('2026-12-10'), { ok: false, error: 'Use o formato DD/MM/AAAA HH:mm.' });
  assert.deepEqual(parseDeadlineText('10/12/26'), { ok: false, error: 'Use o formato DD/MM/AAAA HH:mm.' });
  assert.deepEqual(parseDeadlineText('10/13/2026'), { ok: false, error: 'Data ou horário inválido.' });
  assert.deepEqual(parseDeadlineText('10/12/2026 24:00'), { ok: false, error: 'Data ou horário inválido.' });
  assert.deepEqual(parseDeadlineText('10/12/2026 10:60'), { ok: false, error: 'Data ou horário inválido.' });
  assert.deepEqual(parseDeadlineText('0/12/2026'), { ok: false, error: 'Data ou horário inválido.' });
  assert.deepEqual(parseDeadlineText('31/04/2026'), { ok: false, error: 'Data inexistente no calendário.' });
  assert.deepEqual(parseDeadlineText('29/02/2026'), { ok: false, error: 'Data inexistente no calendário.' });
  assert.equal(parseDeadlineText('29/02/2028').ok, true);
});

test('bolao vote reducers replace the same user and category and can roll back', () => {
  const state = freshState();
  const me = state.profiles[0].id;
  const other = state.profiles[1].id;
  const target = state.categories[0];
  const before = state.bolaoVotes.length;
  const first = createBolaoVote({ editionYear: 2026, userId: me, categoryId: target.id, nomineeId: target.nominees[0].id, now: 'T1' });
  assert.deepEqual(first, {
    edition_year: 2026,
    user_id: me,
    category_id: target.id,
    nominee_id: target.nominees[0].id,
    updated_at: 'T1',
  });
  const voted = setBolaoVote(state, me, target.id, first);
  const changed = setBolaoVote(
    voted,
    me,
    target.id,
    createBolaoVote({ editionYear: 2026, userId: me, categoryId: target.id, nomineeId: target.nominees[1].id, now: 'T2' }),
  );
  const mine = changed.bolaoVotes.filter(vote => vote.user_id === me && vote.category_id === target.id);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].nominee_id, target.nominees[1].id);
  assert.equal(
    changed.bolaoVotes.filter(vote => vote.user_id === other).length,
    state.bolaoVotes.filter(vote => vote.user_id === other).length,
  );
  assert.equal(changed.bolaoVotes.length, voted.bolaoVotes.length);
  assert.equal(setBolaoVote(changed, me, target.id, undefined).bolaoVotes.length, before);
  assert.equal(state.bolaoVotes.length, before);
});

test('bolao submission reducers confirm, reopen and roll back one user', () => {
  const state = freshState();
  const me = state.profiles[0].id;
  const confirmed = createBolaoSubmission({ editionYear: 2026, userId: me, confirm: true, now: 'T1' });
  assert.deepEqual(confirmed, { edition_year: 2026, user_id: me, confirmed_at: 'T1', updated_at: 'T1' });
  const reopened = createBolaoSubmission({ editionYear: 2026, userId: me, confirm: false, now: 'T2' });
  assert.deepEqual(reopened, { edition_year: 2026, user_id: me, confirmed_at: null, updated_at: 'T2' });
  const count = state.bolaoSubmissions.length;
  const a = setBolaoSubmission(state, me, confirmed);
  const b = setBolaoSubmission(a, me, reopened);
  assert.equal(b.bolaoSubmissions.length, a.bolaoSubmissions.length);
  assert.equal(b.bolaoSubmissions.find(item => item.user_id === me)?.confirmed_at, null);
  assert.equal(setBolaoSubmission(b, me, undefined).bolaoSubmissions.length, count);
});

test('personal pick reducers build the pick from a game and restore it as a game', () => {
  const state = freshState();
  const me = state.profiles[0].id;
  const category = state.personalCategories[0];
  const game = GOTY_2026_CURATED_CATALOG[0];
  const pick = createPersonalPick({ editionYear: 2026, userId: me, categoryId: category.id, game, now: 'T1' });
  assert.equal(pick.game_id, game.id);
  assert.equal(pick.game_title, game.title);
  assert.equal(pick.game_image_url, game.image_url ?? null);
  assert.equal(pick.game_release_year, game.effective_release_year ?? game.release_year ?? 2026);
  assert.equal(pick.updated_at, 'T1');
  const next = createPersonalPick({
    editionYear: 2026,
    userId: me,
    categoryId: category.id,
    game: GOTY_2026_CURATED_CATALOG[1],
    now: 'T2',
  });
  const first = setPersonalPick(state, me, category.id, pick);
  const second = setPersonalPick(first, me, category.id, next);
  const mine = second.personalPicks.filter(item => item.user_id === me && item.category_id === category.id);
  assert.deepEqual(mine, [next]);
  assert.equal(setPersonalPick(second, me, category.id, undefined).personalPicks.length, state.personalPicks.length);

  const restored = gameFromPersonalPick(pick);
  assert.equal(restored.id, game.id);
  assert.equal(restored.title, game.title);
  assert.equal(restored.effective_release_year, pick.game_release_year);
  assert.equal(restored.is_eligible_2026, pick.release_eligibility !== 'ineligible');
  assert.equal(gameFromPersonalPick({ ...pick, game_id: null }).id, `title:${game.title}`);
});

test('event and winner reducers patch only what they are given', () => {
  const state = freshState();
  const patched = applyEventPatch(state, { status: 'locked' });
  assert.equal(patched.event.status, 'locked');
  assert.equal(patched.event.voting_closes_at, state.event.voting_closes_at);
  assert.equal(patched.event.personal_voting_open, state.event.personal_voting_open);
  assert.equal(applyEventPatch(state, { votingClosesAt: null }).event.voting_closes_at, null);
  assert.equal(applyEventPatch(state, { votingClosesAt: 'X' }).event.voting_closes_at, 'X');
  assert.equal(applyEventPatch(state, { personalVotingOpen: false }).event.personal_voting_open, false);

  const target = state.categories[2];
  const withWinner = applyCategoryWinner(state, 'admin', target.id, target.nominees[0].id, 'T1');
  const updated = withWinner.categories.find(item => item.id === target.id);
  assert.equal(updated?.winner_nominee_id, target.nominees[0].id);
  assert.equal(updated?.winner_set_at, 'T1');
  assert.equal(updated?.winner_set_by, 'admin');
  assert.deepEqual(
    withWinner.categories.filter(item => item.id !== target.id),
    state.categories.filter(item => item.id !== target.id),
  );
  const cleared = applyCategoryWinner(withWinner, 'admin', target.id, null, 'T2');
  const wiped = cleared.categories.find(item => item.id === target.id);
  assert.deepEqual([wiped?.winner_nominee_id, wiped?.winner_set_at, wiped?.winner_set_by], [null, null, null]);
  const restored = setCategoryWinner(cleared, target.id, { nomineeId: 'n', setAt: 'S', setBy: 'B' });
  assert.equal(restored.categories.find(item => item.id === target.id)?.winner_set_by, 'B');
});

test('pickMetaLine, monogram and cover helpers', () => {
  const pick = { game_release_year: 2026, game_genres: ['RPG', 'Ação', 'Indie'], game_platforms: ['PC', 'PS5', 'Switch'] };
  assert.equal(pickMetaLine(pick), '2026 · RPG · Ação · PC · PS5');
  assert.equal(pickMetaLine(pick, { platforms: 1 }), '2026 · RPG · Ação · PC');
  assert.equal(pickMetaLine(pick, { yearPrefix: 'de ', genres: 1, platforms: 0 }), 'de 2026 · RPG');
  assert.equal(pickMetaLine({ game_release_year: null, game_genres: [], game_platforms: [] }), '');
  assert.equal(monogram('Hollow Knight'), 'HK');
  assert.equal(monogram('Hades'), 'HA');
  assert.equal(monogram('!!!'), '26');

  const categories = freshState().categories;
  const nominee = { ...categories[0].nominees[0], game_query: 'x', image_url: null };
  assert.equal(hasUnresolvedGameCovers([{ ...categories[0], nominees: [nominee] }]), true);
  assert.equal(hasUnresolvedGameCovers([{ ...categories[0], nominees: [{ ...nominee, image_url: 'u' }] }]), false);
  assert.equal(hasUnresolvedGameCovers([{ ...categories[0], nominees: [{ ...nominee, game_query: null }] }]), false);
  assert.equal(hasUnresolvedGameCovers([]), false);
});

test('resolveCoversInBatches walks offsets, sums updates, stops when nothing remains and honours the cap', async () => {
  const offsets: number[] = [];
  const total = await resolveCoversInBatches({
    requestBatch: async offset => {
      offsets.push(offset);
      return offsets.length < 3 ? { updated: 2, next: offset + 20, remaining: 5 } : { updated: 1, remaining: 0 };
    },
  });
  assert.equal(total, 5);
  assert.deepEqual(offsets, [0, 20, 40]);

  let calls = 0;
  const capped = await resolveCoversInBatches({
    maxRounds: 4,
    requestBatch: async () => {
      calls += 1;
      return { remaining: 9 };
    },
  });
  assert.equal(capped, 0);
  assert.equal(calls, 4);

  await assert.rejects(
    resolveCoversInBatches({
      requestBatch: async () => {
        throw new Error('boom');
      },
    }),
    /boom/,
  );
});

test('copy helpers pluralise', () => {
  assert.equal(gotyCopy.correctCount(1), 'acerto');
  assert.equal(gotyCopy.correctCount(2), 'acertos');
  assert.equal(gotyCopy.guessersLine(1), 'pessoa palpitou');
  assert.equal(gotyCopy.guessersLine(3), 'pessoas palpitaram');
  assert.equal(gotyCopy.announcedFraction(2, 30), '2/30 apuradas');
});

test('home GOTY card asks to guess while open and points to the page otherwise', () => {
  assert.deepEqual(gotyCardSummary('open', undefined, 24), { line: 'Bolão e Seu GOTY', action: 'Abrir', primary: false });
  assert.deepEqual(gotyCardSummary('open', 0, 24), { line: '0 de 24 palpites', action: 'Palpitar', primary: true });
  assert.deepEqual(gotyCardSummary('open', 5, 24), { line: '5 de 24 palpites', action: 'Continuar', primary: true });
  assert.deepEqual(gotyCardSummary('open', 24, 24), { line: '24 de 24 palpites', action: 'Abrir', primary: false });
  assert.deepEqual(gotyCardSummary('closed', 3, 24), { line: '3 de 24 palpites', action: 'Abrir', primary: false });
  assert.deepEqual(gotyCardSummary('results', 3, 24), { line: '3 de 24 palpites', action: 'Resultados', primary: false });
});

test('the guess sheet advances only after the first guess of a category, to the next one without a guess', () => {
  const ordered = [category('a', 'main', 1), category('b', 'main', 2), category('c', 'craft', 3)];
  assert.equal(gotyGuessAdvanceTarget(ordered, new Map(), 0, 'a', 'n1')?.id, 'b');
  assert.equal(gotyGuessAdvanceTarget(ordered, new Map([['b', 'x']]), 0, 'a', 'n1')?.id, 'c');
  assert.equal(gotyGuessAdvanceTarget(ordered, new Map([['a', 'n0']]), 0, 'a', 'n1'), null);
  assert.equal(gotyGuessAdvanceTarget(ordered, new Map([['b', 'x'], ['c', 'y']]), 0, 'a', 'n1'), null);
  assert.equal(gotyGuessAdvanceTarget(ordered, new Map([['a', 'x']]), 2, 'c', 'n1')?.id, 'b');
  assert.equal(gotyGuessAdvanceMs(false), 450);
  assert.equal(gotyGuessAdvanceMs(true), 250);
});

test('people without a name read as Membro', () => {
  assert.equal(gotyPersonName({ name: 'Ana' }), 'Ana');
  assert.equal(gotyPersonName({ name: '' }), 'Membro');
  assert.equal(gotyPersonName(null), 'Membro');
});

test('shared picks count distinct titles in common and never count oneself', () => {
  const showcase = {
    user_id: 'b',
    picks: [{ pick: { game_title: 'Hades II' } }, { pick: { game_title: ' hades ii' } }, { pick: { game_title: 'Silksong' } }, { pick: { game_title: 'Outro' } }],
  };
  const myTitles = new Set(['hades ii', 'silksong', 'mine only']);
  assert.equal(gotySharedPickCount(showcase, 'a', myTitles), 2);
  assert.equal(gotySharedPickCount(showcase, 'b', myTitles), 0);
  assert.equal(gotySharedPickCount(showcase, 'a', new Set()), 0);
});

test('the demo picker searches the curated catalog by title without accents', () => {
  assert.equal(searchGotyCuratedCatalog('').length, 18);
  assert.equal(searchGotyCuratedCatalog('', 5).length, 5);
  const first = searchGotyCuratedCatalog('')[0];
  const accentless = first.title.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase();
  assert.ok(searchGotyCuratedCatalog(accentless).some(game => game.id === first.id));
  assert.deepEqual(searchGotyCuratedCatalog('zzz-nada-zzz'), []);
  assert.equal(GOTY_WALL_TOP_GAMES, 6);
});
