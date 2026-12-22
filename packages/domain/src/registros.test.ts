import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameLog, GameStatus } from './diary';
import { groupEntriesByMonth } from './diary-view';
import { formatAverageRating, formatRating, spokenRating } from './ratings';
import {
  actionForm, activityGroupLabel, applyChange, canWant, chooseDate, choosesResult, currentRating, dateChoice, editForm, formChange, formatPartialDate,
  alreadyPlayedLabel, gameActions, instantChange, latestRegistro, notesOfRegistro, notesTimeline, registroDateLabel, registroEnd, registroStart, shelfMove, sortRegistros, startLostNotice, statusChoices, type PartialDate,
} from './registros';

const today = '2026-12-04';
const day = (date: string): PartialDate => ({ date, precision: 'day' });
const registro = (id: string, fields: Partial<GameLog> = {}): GameLog => ({
  id, user_id: 'u', game_id: 'g', played_on: '2026-12-01', status_after: 'finished', rating: null, liked: false, review: null, spoiler: false, platform: null,
  replay: false, visibility: 'public', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', started_on: null, started_precision: null, ended_precision: 'day', ...fields,
});
const undated = (id: string, fields: Partial<GameLog> = {}) => registro(id, { played_on: '1900-01-01', ended_precision: null, ...fields });
const playing = (id: string, start: string | null = '2026-11-12', fields: Partial<GameLog> = {}) =>
  registro(id, { status_after: 'playing', started_on: start, started_precision: start && 'day', played_on: start ?? '2026-12-01', ended_precision: null, ...fields });

test('each moment offers its actions, the likeliest last and primary', () => {
  const shown = (status: GameStatus | null, rating: number | null = 8) =>
    gameActions(status, { rating }).map(action => `${action.label}${action.opensForm ? '…' : ''}${action.primary ? '!' : ''}`);
  assert.deepEqual(shown(null), ['Já joguei…', 'Comecei a jogar!']);
  assert.deepEqual(shown('want'), ['Já joguei…', 'Comecei a jogar!']);
  assert.deepEqual(shown('playing'), ['Larguei…', 'Pausei', 'Terminei…!']);
  assert.deepEqual(shown('paused'), ['Larguei…', 'Terminei…', 'Voltei a jogar!']);
  assert.deepEqual(shown('finished'), ['Fiz 100%…', 'Jogar de novo!']);
  assert.deepEqual(shown('finished', null), ['Fiz 100%…', 'Jogar de novo', 'Dar nota…!']);
  assert.deepEqual(shown('completed'), ['Jogar de novo!']);
  assert.deepEqual(shown('completed', null), ['Jogar de novo', 'Dar nota…!']);
  assert.deepEqual(shown('abandoned', null), ['Jogar do zero', 'Voltei a jogar!']);
  assert.deepEqual([canWant(null), canWant('want'), canWant('paused')], [true, true, false]);
});

test('actions change the current registro, and only starting again creates one', () => {
  const context = { latest: playing('a'), newId: 'new', today };
  assert.deepEqual(instantChange('pause', context), { id: 'a', status_after: 'paused' });
  assert.deepEqual(instantChange('resume', context), { id: 'a', status_after: 'playing' });
  for (const action of ['start', 'replay', 'restart'] as const)
    assert.deepEqual(instantChange(action, context), { id: 'new', status_after: 'playing', started_on: today, started_precision: 'day' });
});

test('a form starts from what is known, and saves what the person sees', () => {
  const context = { latest: playing('a', '2026-11-12', { visibility: 'private', rating: 7 }), newId: 'new', today, visibility: 'public' as const };
  const finish = actionForm('finish', context);
  assert.deepEqual([finish.id, finish.isNew, finish.expectedStatus, finish.status, finish.end, finish.rating, finish.visibility], ['a', false, 'playing', 'finished', day(today), 7, 'private']);
  assert.equal(actionForm('drop', { ...context, latest: playing('a', null, { visibility: 'private', implied: true }) }).visibility, 'public');
  assert.deepEqual([actionForm('drop', context).status, choosesResult(actionForm('drop', context)), choosesResult(finish)], ['abandoned', false, true]);
  const complete = actionForm('complete', { ...context, latest: undated('b') });
  assert.deepEqual([complete.id, complete.status, complete.end], ['b', 'completed', null]);
  const add = actionForm('add', context);
  assert.deepEqual([add.id, add.isNew, add.start, add.end], ['new', true, null, null]);
  assert.deepEqual(formChange({ ...finish, end: { date: '2026-12-04', precision: 'year' }, review: '  ' }), {
    id: 'a', status_after: 'finished', started_on: '2026-11-12', started_precision: 'day', played_on: '2026-01-01', ended_precision: 'year',
    rating: 7, rating_details: null, review: null, spoiler: false, platform: null, visibility: 'private',
  });
  assert.equal('status_after' in formChange(editForm(registro('old', { status_after: null }))), false, 'an old session keeps having no result');
  assert.equal('played_on' in formChange(add), false);
});

test('a change can be shown before the server answers', () => {
  const context = { userId: 'u', gameId: 'g', visibility: 'public' as const, now: '2026-12-04T15:00:00Z' };
  const started = applyChange([registro('old')], instantChange('replay', { latest: null, newId: 'new', today }), context);
  assert.deepEqual([started.status, started.registros.map(({ id }) => id)], ['playing', ['new', 'old']]);
  const form = { ...actionForm('finish', { latest: started.registros[0], newId: 'x', today, visibility: 'public' }), end: day('2026-12-02') };
  const ended = applyChange(started.registros, formChange(form), context);
  assert.deepEqual([ended.status, registroStart(ended.registros[0]), registroEnd(ended.registros[0])], ['finished', null, day('2026-12-02')]);
  const forgotten = applyChange([], formChange({ ...form, id: 'f', start: null, end: null }), context);
  assert.equal(registroDateLabel(forgotten.registros[0], today), 'Sem data');
});

test('a date can be a day, a month, a year or unknown', () => {
  assert.deepEqual([null, day(today), day('2026-12-03'), day('2026-12-02'), { date: today, precision: 'year' } as const].map(date => dateChoice(date, today)), ['none', 'today', 'yesterday', 'day', 'year']);
  assert.deepEqual(chooseDate('yesterday', null, today), day('2026-12-03'));
  assert.deepEqual(chooseDate('month', day('2026-03-10'), today), { date: '2026-03-10', precision: 'month' });
  assert.equal(chooseDate('none', day(today), today), null);
  assert.deepEqual([day('2026-11-12'), day('2025-11-12'), { date: '2026-03-01', precision: 'month' } as const].map(date => formatPartialDate(date, today)), ['12 de novembro', '12 de novembro de 2025', 'março de 2026']);
  assert.equal(startLostNotice({ start: day('2026-11-12'), end: day('2026-11-01') }, today), 'O começo estava em 12 de novembro. Como terminou antes, ele fica sem data.');
  assert.equal(startLostNotice({ start: day('2026-11-12'), end: { date: '2026-01-01', precision: 'year' } }, today), null);
});

test('a registro says when it happened with the precision it has', () => {
  const label = (start: [string, 'day' | 'month' | 'year'] | null, end: [string, 'day' | 'month' | 'year'] | null) =>
    registroDateLabel(registro('a', { started_on: start?.[0] ?? null, started_precision: start?.[1] ?? null, played_on: end?.[0] ?? start?.[0] ?? '1900-01-01', ended_precision: end?.[1] ?? null }), today);
  assert.equal(label(['2026-03-01', 'month'], ['2026-04-01', 'month']), 'Março a abril de 2026');
  assert.equal(label(['2026-11-12', 'day'], ['2026-11-20', 'day']), '12 a 20 de novembro');
  assert.equal(label(['2026-10-12', 'day'], ['2026-11-20', 'day']), '12 de outubro a 20 de novembro');
  assert.equal(label(['2025-12-30', 'day'], ['2026-01-02', 'day']), '30 de dezembro de 2025 a 2 de janeiro de 2026');
  assert.equal(label(['2013-01-01', 'year'], ['2014-01-01', 'year']), '2013 a 2014');
  assert.equal(label(['2026-03-10', 'day'], ['2026-03-10', 'year']), '2026');
  assert.equal(label(null, ['2014-01-01', 'year']), '2014');
  assert.equal(label(['2026-03-10', 'day'], null), 'Começou em 10 de março');
  assert.equal(label(null, null), 'Sem data');
  assert.equal(registroDateLabel(playing('a'), today), 'Desde 12 de novembro');
  assert.equal(registroDateLabel(playing('a', null), today), 'Sem data');
  assert.equal(registroDateLabel({ played_on: '2026-12-01', status_after: 'finished' }, today), '1 de dezembro', 'a row read before the columns exist');
});

test('the current registro is the open one, then the latest; undated ones come last', () => {
  const all = [undated('undated', { rating: 2 }), registro('old', { played_on: '2024-01-01', rating: 9 }), registro('new', { played_on: '2026-11-01' }), playing('open', '2025-01-01')];
  assert.deepEqual(sortRegistros(all).map(({ id }) => id), ['open', 'new', 'old', 'undated']);
  assert.equal(latestRegistro(all)?.id, 'open');
  assert.equal(latestRegistro([registro('session', { status_after: null })]), null);
  assert.equal(currentRating(all), 9);
  assert.deepEqual(groupEntriesByMonth([registro('a'), undated('b')]).map(({ label }) => label), ['dezembro de 2026', 'Sem data']);
  const inYear = (id: string, date: string, precision: 'day' | 'year') => registro(id, { played_on: date, ended_precision: precision });
  assert.deepEqual(
    groupEntriesByMonth([inYear('jan', '2014-01-01', 'day'), inYear('year', '2014-01-01', 'year'), inYear('new year', '2014-01-01', 'day')]).map(({ label, entries }) => [label, entries.length]),
    [['janeiro de 2014', 2], ['2014', 1]], 'a registro known only by its year is not in January');
});

test('notes are divided where a registro started and ended', () => {
  const note = (id: string, createdAt: string) => ({ id, createdAt });
  const notes = [note('before', '2026-08-01T12:00:00Z'), note('during', '2026-09-10T12:00:00Z'), note('last day', '2026-10-01T23:00:00Z'), note('again', '2026-11-20T12:00:00Z')];
  const first = registro('first', { started_on: '2026-09-03', started_precision: 'day', played_on: '2026-10-01', rating: 9 });
  const second = playing('second');
  const all = [second, first, undated('unknown')];
  assert.deepEqual(notesTimeline(notes, [second, first]).map(item => item.kind === 'note' ? item.id : [item.label, item.date.date, item.rating]), [
    'before', ['Começou', '2026-09-03', null], 'during', 'last day', ['Terminou', '2026-10-01', 9], ['Começou de novo', '2026-11-12', null], 'again',
  ]);
  assert.deepEqual(notesOfRegistro(notes, first, all).map(({ id }) => id), ['during', 'last day']);
  assert.deepEqual(notesOfRegistro(notes, second, all).map(({ id }) => id), ['again']);
  assert.deepEqual(notesOfRegistro(notes, playing('no start', null), [first]).map(({ id }) => id), ['again']);
  assert.deepEqual(notesOfRegistro(notes, undated('unknown'), all), []);

  const sameDay = [playing('again', '2026-10-01'), registro('done', { started_on: '2026-10-01', started_precision: 'day', played_on: '2026-10-01' })];
  assert.deepEqual(notesTimeline([], sameDay).map(item => item.kind === 'note' ? item.id : item.label), ['Começou', 'Terminou', 'Começou de novo']);
});

test('ratings read in the scale the person prefers', () => {
  assert.deepEqual([formatRating(9, 5), formatRating(9, 10), formatRating(8.7, 5), formatRating(8.7, 10), formatRating(8, 5)], ['4,5', '9', '4,5', '9', '4']);
  assert.deepEqual([formatAverageRating(8.8, 5), formatAverageRating(8.7, 10)], ['4,4', '8,7']);
  assert.deepEqual([spokenRating(9, 5), spokenRating(9, 10)], ['4,5 de 5 estrelas', '9 de 10']);
  assert.equal(activityGroupLabel({ count: 17 }), 'registrou 17 jogos');
});

test('shelfMove picks how a game lands on a shelf', () => {
  const context = { newId: 'new', today, visibility: 'public' as const };
  assert.deepEqual(shelfMove('want', { status: null, registros: [] }, context), { kind: 'want' });
  assert.deepEqual(shelfMove('want', { status: 'finished', registros: [registro('a')] }, context), { kind: 'already-played' });
  assert.deepEqual(shelfMove('playing', { status: null, registros: [] }, context), { kind: 'act', action: 'start' });
  assert.deepEqual(shelfMove('playing', { status: 'paused', registros: [playing('p', '2026-11-12', { status_after: 'paused' })] }, context), { kind: 'act', action: 'resume' });
  assert.deepEqual(shelfMove('paused', { status: 'playing', registros: [playing('p')] }, context), { kind: 'act', action: 'pause', status: 'paused' });
  assert.deepEqual(shelfMove('paused', { status: 'finished', registros: [registro('a')] }, context), { kind: 'act', action: 'start', status: 'paused' });
  assert.deepEqual(shelfMove('playing', { status: 'abandoned', registros: [registro('d', { status_after: 'abandoned' })] }, context), { kind: 'act', action: 'resume' });
  const fresh = shelfMove('completed', { status: null, registros: [] }, context);
  assert.equal(fresh.kind, 'form');
  if (fresh.kind === 'form') {
    assert.equal(fresh.form.id, 'new');
    assert.equal(fresh.form.isNew, true);
    assert.equal(fresh.form.status, 'completed');
  }
  const finishing = shelfMove('finished', { status: 'playing', registros: [playing('p')] }, context);
  assert.equal(finishing.kind, 'form');
  if (finishing.kind === 'form') {
    assert.equal(finishing.form.id, 'p');
    assert.equal(finishing.form.status, 'finished');
    assert.deepEqual(finishing.form.end, day(today));
  }
});

test('alreadyPlayedLabel names the game', () => {
  assert.equal(alreadyPlayedLabel('Celeste'), 'Você já jogou Celeste');
});

test('one status control reaches only what the actions of the current status allow', () => {
  const shown = (status: Parameters<typeof statusChoices>[0], rating: number | null = null) => {
    const { choices, others } = statusChoices(status, { rating });
    return [choices.map(({ label, selected, action }) => `${label}${selected ? '*' : ''}${action ? `:${action.id}` : ''}`).join(' '), others.map(({ id }) => id).join(' ')];
  };
  assert.deepEqual(shown('playing'), ['Jogando* Terminei:finish Pausei:pause Larguei:drop', '']);
  assert.deepEqual(shown('paused'), ['Jogando:resume Terminei:finish Pausei* Larguei:drop', '']);
  assert.deepEqual(shown('finished'), ['Jogando:replay Terminei* Pausei Larguei', 'complete rate']);
  assert.deepEqual(shown('finished', 8), ['Jogando:replay Terminei* Pausei Larguei', 'complete']);
  assert.deepEqual(shown('completed', 10), ['Jogando:replay Fiz 100%* Pausei Larguei', '']);
  assert.deepEqual(shown('abandoned'), ['Jogando:resume Terminei Pausei Larguei*', 'restart']);
});
