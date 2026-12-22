import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createGotyActions, keys, type Toast } from '@clube-do-jogo/client';
import { createDataClient, DataError, resetDemoGotyState } from '@clube-do-jogo/data';
import { errorLabels, GOTY_2026_EDITION_YEAR, gotyCopy, orderedCategories, type GotyFullState } from '@clube-do-jogo/domain';
import { searchGotyCuratedCatalog } from '@clube-do-jogo/domain/demo';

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

const myPick = (state: GotyFullState, categoryId: string) => state.personalPicks.find(pick => pick.user_id === userId && pick.category_id === categoryId);

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function gate() {
  let open!: () => void;
  const opened = new Promise<void>(resolve => {
    open = resolve;
  });
  return { opened, open };
}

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

test('a second tap on the nominee being saved writes once', async () => {
  const { actions, state, dataClient } = await setup();
  const category = orderedCategories(state().categories)[0];
  const nominee = category.nominees[0];
  const original = dataClient.goty.saveBolaoVote.bind(dataClient.goty);
  const hold = gate();
  let writes = 0;
  dataClient.goty.saveBolaoVote = async input => {
    writes += 1;
    await hold.opened;
    return original(input);
  };
  const first = actions.selectVote(category.id, nominee.id);
  await tick();
  assert.equal(writes, 1);
  const second = actions.selectVote(category.id, nominee.id);
  hold.open();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(writes, 1);
});

test('A then B then A ends on A on screen and on the server, skipping B', async () => {
  const { actions, state, dataClient } = await setup();
  const category = orderedCategories(state().categories)[0];
  const [a, b] = category.nominees;
  const original = dataClient.goty.saveBolaoVote.bind(dataClient.goty);
  const hold = gate();
  const sent: string[] = [];
  dataClient.goty.saveBolaoVote = async input => {
    sent.push(input.nomineeId);
    if (sent.length === 1) await hold.opened;
    return original(input);
  };
  const taps = [actions.selectVote(category.id, a.id)];
  await tick();
  taps.push(actions.selectVote(category.id, b.id), actions.selectVote(category.id, a.id));
  assert.equal(myVote(state(), category.id), a.id);
  hold.open();
  await Promise.all(taps);
  assert.deepEqual(sent, [a.id, a.id]);
  assert.equal(myVote(state(), category.id), a.id);
  const saved = await dataClient.goty.readFullState({ userId, isDemo: true, editionYear });
  assert.equal(myVote(saved, category.id), a.id);
});

test('changes made while a guess is saving reach the server after it, in order', async () => {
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
  const first = actions.selectVote(category.id, a.id);
  await tick();
  await Promise.all([first, actions.selectVote(category.id, b.id)]);
  assert.deepEqual(order, [a.id, b.id]);
  assert.equal(myVote(state(), category.id), b.id);
  const saved = await dataClient.goty.readFullState({ userId, isDemo: true, editionYear });
  assert.equal(myVote(saved, category.id), b.id);
});

test('a refused guess does not undo a later guess the server accepted', async () => {
  const { actions, state, dataClient, toasts } = await setup();
  const category = orderedCategories(state().categories)[0];
  const [a, b] = category.nominees;
  const original = dataClient.goty.saveBolaoVote.bind(dataClient.goty);
  const hold = gate();
  dataClient.goty.saveBolaoVote = async input => {
    if (input.nomineeId === a.id) {
      await hold.opened;
      throw new DataError('salvar palpite do Bolão', 'Falhou.');
    }
    return original(input);
  };
  const first = actions.selectVote(category.id, a.id);
  await tick();
  const second = actions.selectVote(category.id, b.id);
  hold.open();
  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.equal(myVote(state(), category.id), b.id);
  assert.equal(toasts.filter(toast => toast.tone === 'error').length, 1);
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
  assert.deepEqual(results, [true, true]);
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

test('a failed admin change leaves a later accepted change in place', async () => {
  const { actions, state, dataClient } = await setup();
  const original = dataClient.goty.updateEventSettings.bind(dataClient.goty);
  const hold = gate();
  dataClient.goty.updateEventSettings = async input => {
    if (input.status) {
      await hold.opened;
      throw new DataError('atualizar configurações do GOTY 2026', 'Sem permissão.');
    }
    return original(input);
  };
  const locking = actions.updateEvent({ status: 'locked' });
  await tick();
  const closing = actions.updateEvent({ personalVotingOpen: false });
  assert.equal(await closing, true);
  hold.open();
  assert.equal(await locking, false);
  assert.equal(state().event.status, 'open');
  assert.equal(state().event.personal_voting_open, false);
});

test('a failed admin change after a later one on the same field keeps the later one', async () => {
  const { actions, state, dataClient } = await setup();
  const original = dataClient.goty.updateEventSettings.bind(dataClient.goty);
  const hold = gate();
  dataClient.goty.updateEventSettings = async input => {
    if (input.status === 'locked') {
      await hold.opened;
      throw new DataError('atualizar configurações do GOTY 2026', 'Sem permissão.');
    }
    return original(input);
  };
  const locking = actions.updateEvent({ status: 'locked' });
  await tick();
  const closing = actions.updateEvent({ status: 'closed' });
  hold.open();
  assert.deepEqual(await Promise.all([locking, closing]), [false, true]);
  assert.equal(state().event.status, 'closed');
});

test('undo after a newer pick in the same category changes nothing', async () => {
  const { actions, state, dataClient, toasts } = await setup();
  const category = state().personalCategories[0];
  const [first, second] = searchGotyCuratedCatalog('');
  await actions.savePick(category.id, first);
  await actions.clearPick(category.id);
  const undo = toasts.at(-1)!.undo!;
  await actions.savePick(category.id, second);
  const original = dataClient.goty.savePersonalPick.bind(dataClient.goty);
  let writes = 0;
  dataClient.goty.savePersonalPick = async input => {
    writes += 1;
    return original(input);
  };
  undo();
  await tick();
  assert.equal(writes, 0);
  assert.equal(myPick(state(), category.id)?.game_title, second.title);
});

test('Remover pressed while a pick is saving removes it after the save', async () => {
  const { actions, state, dataClient } = await setup();
  const category = state().personalCategories[0];
  const game = searchGotyCuratedCatalog('')[0];
  const save = dataClient.goty.savePersonalPick.bind(dataClient.goty);
  const clear = dataClient.goty.clearPersonalPick.bind(dataClient.goty);
  const hold = gate();
  const calls: string[] = [];
  dataClient.goty.savePersonalPick = async input => {
    calls.push('save');
    await hold.opened;
    return save(input);
  };
  dataClient.goty.clearPersonalPick = async input => {
    calls.push('clear');
    return clear(input);
  };
  const saving = actions.savePick(category.id, game);
  await tick();
  const clearing = actions.clearPick(category.id);
  assert.equal(myPick(state(), category.id), undefined);
  hold.open();
  assert.deepEqual(await Promise.all([saving, clearing]), [true, true]);
  assert.deepEqual(calls, ['save', 'clear']);
  assert.equal(myPick(state(), category.id), undefined);
  const saved = await dataClient.goty.readFullState({ userId, isDemo: true, editionYear });
  assert.equal(myPick(saved, category.id), undefined);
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
