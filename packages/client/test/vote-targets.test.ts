import assert from 'node:assert/strict';
import test from 'node:test';
import { clearPendingVoteEffects, VOTE_EFFECT_SETTLE_MS, type DataSupabaseClient } from '@clube-do-jogo/data';
import { createVoteLedgerStore, trackVote, voteBallot, type AddToVoteOutcome, type AddToVoteTarget } from '@clube-do-jogo/domain';
import { addToChosenClubs, addToVoteActions, runAddToVote, type AddToVoteActions, type AddToVoteFlow } from '../src/vote-targets';

const target = (overrides: Partial<AddToVoteTarget> = {}): AddToVoteTarget => ({
  clubId: 'c1',
  voteMonth: '2026-12',
  myChoice: null,
  wouldPlayUsed: 0,
  voteLimit: null,
  locked: false,
  ...overrides,
});

function votesClient(respond: () => Promise<{ error: unknown }>) {
  const inserts: unknown[] = [];
  const client = {
    from: (table: string) => {
      assert.equal(table, 'votes');
      return {
        insert: (row: unknown) => {
          inserts.push(row);
          return respond();
        },
      };
    },
  } as unknown as DataSupabaseClient;
  return { client, inserts };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

test('trackVote marks the ballot pending, then saved or failed', async () => {
  const ledger = createVoteLedgerStore();
  const ballot = voteBallot('c1', 'u1', '2026-12');
  assert.equal(ballot, 'c1:u1:2026-12');
  const gate = deferred();
  const saving = trackVote(ledger, ballot, 'g1', 'would_play', async () => {
    await gate.promise;
    return { error: null };
  });
  assert.deepEqual(ledger.get(ballot).get('g1'), { inFlight: 1, pending: 'would_play', saved: null, savedAt: 0 });
  gate.resolve();
  await saving;
  assert.deepEqual(ledger.get(ballot).get('g1'), { inFlight: 0, pending: null, saved: 'would_play', savedAt: 1 });

  await trackVote(ledger, ballot, 'g2', 'would_play', async () => ({ error: new Error('no') }));
  assert.equal(ledger.get(ballot).has('g2'), false);

  await assert.rejects(trackVote(ledger, ballot, 'g3', 'would_play', async () => Promise.reject(new Error('offline'))));
  assert.equal(ledger.get(ballot).has('g3'), false);
});

test('a second add of the same game while the first is in flight writes once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = deferred();
  const { client, inserts } = votesClient(async () => {
    await gate.promise;
    return { error: null };
  });
  const requests: { path: string; method?: string; body: unknown }[] = [];
  const actions = addToVoteActions('u1', {
    clientFor: () => client,
    ledger: createVoteLedgerStore(),
    request: async (path, init) => {
      requests.push({ path, method: init?.method, body: JSON.parse(String(init?.body)) });
      return new Response('{}');
    },
  });
  const first = actions.add('c1', 'g1', '2026-12');
  const second = actions.add('c1', 'g1', '2026-12');
  assert.equal(first, second);
  gate.resolve();
  assert.equal(await first, 'added');
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0], { club_id: 'c1', user_id: 'u1', game_id: 'g1', vote_month: '2026-12', choice: 'would_play', reason: null, reason_text: null });
  assert.deepEqual(requests, []);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  assert.deepEqual(requests, [{ path: '/api/push/voting-threshold', method: 'POST', body: { clubId: 'c1', action: 'vote-saved', voteMonth: '2026-12', gameId: 'g1', gameIds: ['g1'] } }]);
});

test('an add still saving when the member signs out and another signs in sends nothing once it lands', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = deferred();
  const { client, inserts } = votesClient(async () => {
    await gate.promise;
    return { error: null };
  });
  const requests: string[] = [];
  const actions = addToVoteActions('u1', {
    clientFor: () => client,
    ledger: createVoteLedgerStore(),
    request: async (path) => {
      requests.push(path);
      return new Response('{}');
    },
  });
  const adding = actions.add('c1', 'g1', '2026-12');
  assert.equal(inserts.length, 1);
  clearPendingVoteEffects();
  clearPendingVoteEffects();
  gate.resolve();
  assert.equal(await adding, 'added');
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS * 2);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests, []);
});

test('a refused insert maps to its outcome and rolls the ledger back', async () => {
  const ledger = createVoteLedgerStore();
  const { client } = votesClient(async () => ({ error: { code: '23505', message: 'duplicate' } }));
  const requests: string[] = [];
  const actions = addToVoteActions('u1', {
    clientFor: () => client,
    ledger,
    request: async (path) => {
      requests.push(path);
      return new Response('{}');
    },
  });
  assert.equal(await actions.add('c1', 'g1', '2026-12'), 'already');
  assert.deepEqual(requests, []);
  assert.equal(ledger.get(voteBallot('c1', 'u1', '2026-12')).has('g1'), false);
});

test('a missing client reports failed without throwing', async () => {
  const actions = addToVoteActions('u1', { clientFor: () => null, ledger: createVoteLedgerStore(), request: async () => new Response('{}') });
  assert.equal(await actions.add('c1', 'g1', '2026-12'), 'failed');
});

test('addToChosenClubs writes only to open clubs and reports the rest', async () => {
  const added: string[] = [];
  const results = await addToChosenClubs(
    {
      add: async (clubId) => {
        added.push(clubId);
        return 'added';
      },
    },
    'g1',
    ['open', 'voted', 'limit', 'closed', 'locked', 'unknown'],
    new Map<string, AddToVoteTarget | null>([
      ['open', target({ clubId: 'open' })],
      ['voted', target({ clubId: 'voted', myChoice: 'neutral' })],
      ['limit', target({ clubId: 'limit', voteLimit: 2, wouldPlayUsed: 2 })],
      ['closed', target({ clubId: 'closed', voteMonth: null })],
      ['locked', target({ clubId: 'locked', locked: true })],
      ['unknown', null],
    ]),
  );
  assert.deepEqual(added, ['open']);
  assert.deepEqual(Object.fromEntries(results), { open: 'added', voted: 'already', limit: 'limit', closed: 'blocked', locked: 'blocked', unknown: 'failed' });
});

function harness({ clubs, read, outcome = 'added' }: { clubs: number; read?: () => Promise<AddToVoteTarget>; outcome?: AddToVoteOutcome }) {
  const shown: Array<{ message: string; tone?: string; undo?: () => void }> = [];
  const picked: Array<string | null> = [];
  const errors: unknown[] = [];
  const calls = { add: 0, remove: 0 };
  const actions: AddToVoteActions = {
    readTarget: read ?? (async () => target()),
    add: async () => {
      calls.add += 1;
      return outcome;
    },
    remove: async () => {
      calls.remove += 1;
      return { error: null };
    },
  };
  const flow: AddToVoteFlow = {
    clubs: Array.from({ length: clubs }, (_, i) => ({ id: `c${i + 1}`, name: `Clube ${i + 1}` })),
    currentClubId: 'c2',
    openPicker: (_game, current) => picked.push(current),
    showError: (error) => errors.push(error),
  };
  const session = { isDemo: false, userId: 'u1', notify: { show: (t: { message: string; tone?: 'error'; undo?: () => void }) => void shown.push(t), dismiss: () => undefined } };
  return { shown, picked, errors, calls, actions, flow, session };
}

const game = { id: 'g1', title: 'Hades' };

test('demo and clubless members get a message and nothing is written', async () => {
  const demo = harness({ clubs: 2 });
  await runAddToVote({ ...demo.session, isDemo: true }, demo.actions, demo.flow, game);
  assert.deepEqual(demo.shown.map((t) => t.message), ['A votação fica nos clubes de verdade.']);
  const none = harness({ clubs: 0 });
  await runAddToVote(none.session, none.actions, none.flow, game);
  assert.deepEqual(none.shown.map((t) => t.message), ['Entre em um clube para votar.']);
  assert.equal(demo.calls.add + none.calls.add, 0);
});

test('several clubs open the picker with the current club', async () => {
  const h = harness({ clubs: 3 });
  await runAddToVote(h.session, h.actions, h.flow, game);
  assert.deepEqual(h.picked, ['c2']);
  assert.equal(h.calls.add, 0);
});

test('one club skips the picker, adds, and the undo removes the vote', async () => {
  const h = harness({ clubs: 1 });
  await runAddToVote(h.session, h.actions, h.flow, game);
  assert.equal(h.picked.length, 0);
  assert.equal(h.calls.add, 1);
  assert.equal(h.shown[0].message, 'Hades entrou na votação · Clube 1');
  h.shown[0].undo?.();
  await new Promise((done) => setImmediate(done));
  assert.equal(h.calls.remove, 1);
});

test('one club where the member already voted reports it without writing', async () => {
  const h = harness({ clubs: 1, read: async () => target({ myChoice: 'would_play' }) });
  await runAddToVote(h.session, h.actions, h.flow, game);
  assert.equal(h.calls.add, 0);
  assert.deepEqual(h.shown, [{ message: 'Já estava na votação · Clube 1' }]);
});

test('a failed add is shown as an error without undo, a failed read goes to showError', async () => {
  const failed = harness({ clubs: 1, outcome: 'failed' });
  await runAddToVote(failed.session, failed.actions, failed.flow, game);
  assert.deepEqual(failed.shown, [{ message: 'Não deu certo. Tente de novo. · Clube 1', tone: 'error' }]);
  const unreadable = harness({ clubs: 1, read: async () => Promise.reject(new Error('offline')) });
  await runAddToVote(unreadable.session, unreadable.actions, unreadable.flow, game);
  assert.equal(unreadable.errors.length, 1);
  assert.equal(unreadable.shown.length, 0);
});
