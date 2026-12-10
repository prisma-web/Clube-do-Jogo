import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createGotyActions, keys, type Toast } from '@clube-do-jogo/client';
import { createDataClient, DataError, resetDemoGotyState } from '@clube-do-jogo/data';
import { errorLabels, GOTY_2026_EDITION_YEAR, gotyCopy, orderedCategories, searchGotyCuratedCatalog, type GotyFullState } from '@clube-do-jogo/domain';

const userId = 'demo-user';
const editionYear = GOTY_2026_EDITION_YEAR;

async function setup() {
  resetDemoGotyState();
  const dataClient = createDataClient();
  await dataClient.goty.updateEventSettings({ userId, isDemo: true, editionYear, status: 'open', votingClosesAt: null, personalVotingOpen: true });
  const toasts: Toast[] = [];
  const session = { userId, isDemo: true, sessionEpoch: 1, dataClient, notify: { show: (toast: Toast) => void toasts.push(toast), dismiss: () => undefined } };
  const queryClient = new QueryClient();
  const key = [...keys.goty(session, editionYear)];
  queryClient.setQueryData(key, await dataClient.goty.readFullState({ userId, isDemo: true, editionYear }));
  const state = () => queryClient.getQueryData<GotyFullState>(key)!;
  const actions = createGotyActions({ queryClient, session, editionYear });
  return { dataClient, actions, state, toasts };
}

const myVote = (state: GotyFullState, categoryId: string) => state.bolaoVotes.find(vote => vote.user_id === userId && vote.category_id === categoryId)?.nominee_id;

beforeEach(() => resetDemoGotyState());

test('a guess shows at once and stays after the server accepts it', async () => {
  const { actions, state, dataClient } = await setup();
  const category = orderedCategories(state().categories)[0];
  const nominee = category.nominees[1];
  const pending = actions.selectVote(category.id, nominee.id);
  assert.equal(myVote(state(), category.id), nominee.id);
  assert.equal(await pending, true);
  const saved = await dataClient.goty.readFullState({ userId, isDemo: true, editionYear });
  assert.equal(myVote(saved, category.id), nominee.id);
});

test('a refused guess rolls back to the previous one and shows an error', async () => {
  const { actions, state, dataClient, toasts } = await setup();
  const category = orderedCategories(state().categories)[0];
  const [first, second] = category.nominees;
  assert.equal(await actions.selectVote(category.id, first.id), true);
  dataClient.goty.saveBolaoVote = async () => {
    throw new DataError('salvar palpite do Bolão', 'O Bolão GOTY 2026 está encerrado para novas alterações.');
  };
  assert.equal(await actions.selectVote(category.id, second.id), false);
  assert.equal(myVote(state(), category.id), first.id);
  assert.equal(toasts.at(-1)?.tone, 'error');
  assert.equal(toasts.at(-1)?.message, errorLabels.generic);
});

test('a double tap on the same nominee writes once', async () => {
  const { actions, state, dataClient } = await setup();
  const category = orderedCategories(state().categories)[0];
  const nominee = category.nominees[0];
  const original = dataClient.goty.saveBolaoVote.bind(dataClient.goty);
  let writes = 0;
  dataClient.goty.saveBolaoVote = async input => {
    writes += 1;
    return original(input);
  };
  await Promise.all([actions.selectVote(category.id, nominee.id), actions.selectVote(category.id, nominee.id)]);
  await actions.selectVote(category.id, nominee.id);
  assert.equal(writes, 1);
});

test('quick changes in one category reach the server in the order they were made', async () => {
  const { actions, state, dataClient } = await setup();
  const category = orderedCategories(state().categories)[0];
  const [a, b] = category.nominees;
  const original = dataClient.goty.saveBolaoVote.bind(dataClient.goty);
  const order: string[] = [];
  dataClient.goty.saveBolaoVote = async input => {
    if (input.nomineeId === a.id) await new Promise(resolve => setTimeout(resolve, 30));
    order.push(input.nomineeId);
    return original(input);
  };
  await Promise.all([actions.selectVote(category.id, a.id), actions.selectVote(category.id, b.id)]);
  assert.deepEqual(order, [a.id, b.id]);
  assert.equal(myVote(state(), category.id), b.id);
  const saved = await dataClient.goty.readFullState({ userId, isDemo: true, editionYear });
  assert.equal(myVote(saved, category.id), b.id);
});

test('confirming twice in a row sends one confirmation and says so once', async () => {
  const { actions, state, dataClient, toasts } = await setup();
  const original = dataClient.goty.setBolaoConfirmation.bind(dataClient.goty);
  let writes = 0;
  dataClient.goty.setBolaoConfirmation = async input => {
    writes += 1;
    return original(input);
  };
  const results = await Promise.all([actions.setConfirmation(true), actions.setConfirmation(true)]);
  assert.deepEqual(results, [true, false]);
  assert.equal(writes, 1);
  assert.ok(state().bolaoSubmissions.find(item => item.user_id === userId)?.confirmed_at);
  assert.deepEqual(toasts.map(toast => toast.message), [gotyCopy.confirmedToast]);
});

test('removing a Seu GOTY pick offers undo, and undo puts the same game back', async () => {
  const { actions, state, toasts } = await setup();
  const category = state().personalCategories[0];
  const game = searchGotyCuratedCatalog('')[0];
  assert.equal(await actions.savePick(category.id, game), true);
  assert.equal(await actions.clearPick(category.id), true);
  assert.equal(state().personalPicks.some(pick => pick.user_id === userId && pick.category_id === category.id), false);
  const toast = toasts.at(-1)!;
  assert.equal(toast.message, gotyCopy.pickRemoved(game.title));
  toast.undo!();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(state().personalPicks.find(pick => pick.user_id === userId && pick.category_id === category.id)?.game_title, game.title);
});

test('an admin change that fails restores the event as it was', async () => {
  const { actions, state, dataClient } = await setup();
  const before = state().event;
  dataClient.goty.updateEventSettings = async () => {
    throw new DataError('atualizar configurações do GOTY 2026', 'Sem permissão.');
  };
  assert.equal(await actions.updateEvent({ status: 'locked' }), false);
  assert.deepEqual(state().event, before);
});

test('setting the winner already shown sends nothing', async () => {
  const { actions, state, dataClient } = await setup();
  const category = orderedCategories(state().categories)[0];
  let writes = 0;
  const original = dataClient.goty.setCategoryWinner.bind(dataClient.goty);
  dataClient.goty.setCategoryWinner = async input => {
    writes += 1;
    return original(input);
  };
  assert.equal(await actions.setWinner(category.id, category.nominees[0].id), true);
  assert.equal(await actions.setWinner(category.id, category.nominees[0].id), true);
  assert.equal(writes, 1);
  assert.equal(state().categories.find(item => item.id === category.id)?.winner_nominee_id, category.nominees[0].id);
});
