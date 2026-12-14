import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createAdminDataClient,
  createDataClient,
  DemoStore,
  type ClubGameUndoPreview,
  type DataPort,
} from '../../packages/data/src/index';

type QueryResult = { data: unknown; error: Error | null };
type RpcCall = { name: string; args: Record<string, unknown> | undefined };
type GameQueryOptions = { ilike: Record<string, string>; limit: number | undefined; order: string[] };
type ClubRole = 'owner' | 'admin' | 'member';
type CycleSnapshot = { id: string; month: string; game_id: string };
type ChangeRow = {
  id: string;
  club_id: string;
  before_cycle: CycleSnapshot | null;
  after_cycle: CycleSnapshot;
  created_at: string;
  reverted_at: string | null;
};

const CLUB = '00000000-0000-4000-8000-0000000000c1';

class FakeQuery implements PromiseLike<QueryResult> {
  private readonly filters = new Map<string, unknown>();
  private readonly ilikeFilters = new Map<string, string>();
  private readonly ordering: string[] = [];
  private requestedLimit: number | undefined;

  constructor(
    private readonly backend: FakeAdminBackend,
    private readonly table: string,
  ) {}

  select() {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.set(column, value);
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.set(`${column}:in`, values);
    return this;
  }

  order(...args: [string?, unknown?]) {
    const [column] = args;
    if (column) this.ordering.push(column);
    return this;
  }

  ilike(column: string, pattern: string) {
    this.ilikeFilters.set(column, pattern);
    return this;
  }

  limit(value: number) {
    this.requestedLimit = value;
    return this;
  }

  maybeSingle(): Promise<QueryResult> {
    return Promise.resolve(this.backend.query(this.table, this.filters, true));
  }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.backend.query(this.table, this.filters, false, {
      ilike: Object.fromEntries(this.ilikeFilters),
      limit: this.requestedLimit,
      order: this.ordering,
    })).then(onfulfilled, onrejected);
  }
}

function unescapeIlike(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '\\' && index + 1 < value.length && '\\%_'.includes(value[index + 1])) {
      result += value[index + 1];
      index += 1;
    } else {
      result += value[index];
    }
  }
  return result;
}

class FakeAdminBackend {
  userId = 'admin-a';
  profiles = [
    { id: 'admin-a', name: 'Ada', avatar_url: null },
    { id: 'member-b', name: 'Bia', avatar_url: null },
    { id: 'outsider-c', name: 'Caio', avatar_url: null },
  ];
  roles = new Map<string, ClubRole>([['admin-a', 'owner'], ['member-b', 'member']]);
  active: { id: string; month: string; game_id: string; started_at: string } | null = {
    id: 'cycle-2026-09',
    month: '2026-09',
    game_id: 'game-old',
    started_at: '2026-09-01T00:00:00.000Z',
  };
  changes: ChangeRow[] = [];
  undoPreview: ClubGameUndoPreview | null = null;
  calls: RpcCall[] = [];
  clubFilters: unknown[] = [];
  gameQueries: GameQueryOptions[] = [];
  games = [
    { id: 'hades', title: 'Hades', duration_hours: 22, image_url: 'hades.jpg', description: 'Hades' },
    { id: 'literal-percent', title: '100% Fun', duration_hours: 4, image_url: 'percent.jpg', description: 'Percent' },
    { id: 'literal-under', title: 'A_B', duration_hours: 4, image_url: 'under.jpg', description: 'Underscore' },
    ...Array.from({ length: 45 }, (_, index) => ({
      id: `catalog-${String(index).padStart(2, '0')}`,
      title: `Catalog ${String(index).padStart(2, '0')}`,
      duration_hours: 1,
      image_url: `catalog-${index}.jpg`,
      description: `Catalog ${index}`,
    })),
  ];
  rpcOverride?: (name: string, args: Record<string, unknown> | undefined) => Promise<QueryResult>;

  readonly port: DataPort;

  constructor() {
    this.port = {
      auth: { verifiedUserId: async () => this.userId },
      database: {
        from: (table: string) => new FakeQuery(this, table),
        rpc: (name: string, args?: Record<string, unknown>) => this.rpc(name, args),
      },
    } as unknown as DataPort;
  }

  set admin(value: boolean) {
    this.roles.set('admin-a', value ? 'owner' : 'member');
  }

  query(table: string, filters: Map<string, unknown>, single: boolean, options: GameQueryOptions = { ilike: {}, limit: undefined, order: [] }): QueryResult {
    if (['club_memberships', 'club_cycles', 'club_cycle_changes'].includes(table)) this.clubFilters.push(filters.get('club_id'));
    if (table === 'profiles') {
      const ids = filters.get('id:in') as string[] | undefined;
      return { data: this.profiles.filter(profile => !ids || ids.includes(profile.id)), error: null };
    }
    if (table === 'club_memberships') {
      if (filters.get('club_id') !== CLUB) return { data: single ? null : [], error: null };
      const target = filters.get('user_id');
      if (single) return { data: typeof target === 'string' && this.roles.has(target) ? { role: this.roles.get(target) } : null, error: null };
      return { data: [...this.roles].map(([user_id, role]) => ({ user_id, role })), error: null };
    }
    if (table === 'club_cycles') return { data: filters.get('club_id') === CLUB ? this.active : null, error: null };
    if (table === 'club_cycle_changes') return { data: filters.get('club_id') === CLUB ? this.changes : [], error: null };
    if (table === 'games') {
      this.gameQueries.push(options);
      let games = [...this.games];
      const pattern = options.ilike.title;
      if (pattern) {
        const search = unescapeIlike(pattern.slice(1, -1)).toLocaleLowerCase('pt-BR');
        games = games.filter(game => game.title.toLocaleLowerCase('pt-BR').includes(search));
      }
      games.sort((left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id));
      return { data: options.limit === undefined ? games : games.slice(0, options.limit), error: null };
    }
    throw new Error(`consulta inesperada em ${table}`);
  }

  async rpc(name: string, args?: Record<string, unknown>): Promise<QueryResult> {
    this.calls.push({ name, args });
    if (this.rpcOverride) return this.rpcOverride(name, args);
    if (name === 'manage_club_member') return { data: null, error: new Error('Action not permitted') };
    if (name === 'scoped_cycle_undo_preview') return { data: this.undoPreview, error: null };
    if (name === 'scoped_cycle_undo') return { data: null, error: new Error('undo não configurado') };
    if (name === 'scoped_cycle_redo') return { data: null, error: new Error('Redo expired or superseded') };
    throw new Error(`RPC inesperado ${name}`);
  }
}

function preview(overrides: Partial<ClubGameUndoPreview> = {}): ClubGameUndoPreview {
  return {
    event_id: 'event-1',
    cycle_month: '2026-10',
    action: 'created',
    comments: 0,
    reactions: 0,
    votes: 0,
    ranking_rows: 0,
    progress_snapshots: 0,
    note_snapshots: 0,
    reward_grants: 0,
    blocked: false,
    ...overrides,
  };
}

function change(overrides: Partial<ChangeRow> & { month?: string; game?: string } = {}): ChangeRow {
  const { month = '2026-10', game = 'game-new', ...rest } = overrides;
  return {
    id: 'event-1',
    club_id: CLUB,
    before_cycle: { id: 'cycle-2026-09', month: '2026-09', game_id: 'game-old' },
    after_cycle: { id: `cycle-${month}`, month, game_id: game },
    created_at: '2026-09-10T10:00:00.000Z',
    reverted_at: null,
    ...rest,
  };
}

function adminClient(backend: FakeAdminBackend, options: { now?: () => Date } = {}) {
  return createAdminDataClient({ port: backend.port, clubId: CLUB, ...options });
}

test('catálogo administrativo busca jogos persistidos, ordena, limita e trata curingas literalmente', async () => {
  const backend = new FakeAdminBackend();
  const client = adminClient(backend);

  assert.deepEqual((await client.readGameOptions({ userId: 'admin-a', isDemo: false, search: 'hades' })).map(game => game.id), ['hades']);
  assert.deepEqual(backend.gameQueries.at(-1), { ilike: { title: '%hades%' }, limit: 25, order: ['title', 'id'] });

  assert.deepEqual((await client.readGameOptions({ userId: 'admin-a', isDemo: false, search: '100%' })).map(game => game.id), ['literal-percent']);
  assert.equal(backend.gameQueries.at(-1)?.ilike.title, '%100\\%%');
  assert.deepEqual((await client.readGameOptions({ userId: 'admin-a', isDemo: false, search: 'A_B' })).map(game => game.id), ['literal-under']);
  assert.equal(backend.gameQueries.at(-1)?.ilike.title, '%A\\_B%');

  const all = await client.readGameOptions({ userId: 'admin-a', isDemo: false });
  assert.equal(all.length, 25);
  assert.equal((await client.readGameOptions({ userId: 'admin-a', isDemo: false, search: 'catalog', limit: 100 })).length, 40);
  assert.equal(backend.gameQueries.at(-1)?.limit, 40);
  assert.deepEqual(await client.readGameOptions({ userId: 'admin-a', isDemo: false, search: 'does-not-exist' }), []);
});

test('catálogo administrativo preserva o guard de administrador do clube antes da consulta', async () => {
  const backend = new FakeAdminBackend();
  backend.admin = false;
  const client = adminClient(backend);

  await assert.rejects(client.readGameOptions({ userId: 'admin-a', isDemo: false, search: 'hades' }), /Somente administradores/);
  assert.equal(backend.gameQueries.length, 0);
  assert.deepEqual(backend.clubFilters, [CLUB]);
});

test('administração ao vivo exige um clube ativo e nunca usa papéis globais', async () => {
  const backend = new FakeAdminBackend();
  const client = createAdminDataClient({ port: backend.port });
  await assert.rejects(client.readAdminUsers({ userId: 'admin-a', isDemo: false }), /Escolha um clube/);
  await assert.rejects(client.previewClubGameChange({ userId: 'admin-a', isDemo: false, gameId: 'hades', mode: 'next' }), /Escolha um clube/);
  assert.deepEqual(backend.calls, []);
});

test('administração ao vivo confirma o usuário do port antes de ler cargo ou ciclo', async () => {
  const backend = new FakeAdminBackend();
  backend.userId = 'member-b';
  const client = adminClient(backend);
  await assert.rejects(client.previewClubGameChange({ userId: 'admin-a', isDemo: false, gameId: 'hades', mode: 'next' }), /Sua sessão mudou/);
  backend.userId = 'admin-a';
  backend.admin = false;
  await assert.rejects(client.previewClubGameChange({ userId: 'admin-a', isDemo: false, gameId: 'hades', mode: 'next' }), /Somente administradores/);
  assert.deepEqual(backend.clubFilters, [CLUB]);
  assert.deepEqual(backend.calls, []);
});

test('catálogo administrativo em demo usa o DemoStore e respeita o guard local', async () => {
  const client = createAdminDataClient({ demo: new DemoStore() });

  assert.deepEqual((await client.readGameOptions({ userId: 'demo-user', isDemo: true, search: 'hades' })).map(game => game.id), ['hades']);
  assert.deepEqual((await client.readGameOptions({ userId: 'demo-user', isDemo: true, search: 'does-not-exist' })), []);
  await assert.rejects(client.readGameOptions({ userId: 'bia', isDemo: true, search: 'hades' }), /Somente administradores/);
});

test('lista administrativa exige cargo no clube e mostra só os membros do clube', async () => {
  const backend = new FakeAdminBackend();
  const client = adminClient(backend);
  backend.admin = false;
  await assert.rejects(client.readAdminUsers({ userId: 'admin-a', isDemo: false }), /Somente administradores/);
  await assert.rejects(client.setUserRole({
    userId: 'admin-a',
    isDemo: false,
    targetUserId: 'member-b',
    role: 'admin',
  }), /Somente administradores/);

  backend.admin = true;
  assert.deepEqual(await client.readAdminUsers({ userId: 'admin-a', isDemo: false }), [
    { id: 'admin-a', name: 'Ada', avatar_url: null, role: 'admin', clubRole: 'owner' },
    { id: 'member-b', name: 'Bia', avatar_url: null, role: 'member', clubRole: 'member' },
  ]);
});

test('cargos mudam só pelo dono, via manage_club_member, e o cargo do dono não muda', async () => {
  const backend = new FakeAdminBackend();
  const client = adminClient(backend);

  await assert.rejects(client.setUserRole({ userId: 'admin-a', isDemo: false, targetUserId: 'admin-a', role: 'member' }), /dono do clube/);
  await assert.rejects(client.setUserRole({ userId: 'admin-a', isDemo: false, targetUserId: 'member-b', role: 'admin' }), /Somente administradores do clube/);
  assert.deepEqual(backend.calls, [{
    name: 'manage_club_member',
    args: { target_club: CLUB, target_user: 'member-b', action: 'admin' },
  }]);

  backend.roles.set('admin-a', 'admin');
  backend.roles.set('member-c', 'member');
  await assert.rejects(client.setUserRole({ userId: 'admin-a', isDemo: false, targetUserId: 'member-c', role: 'admin' }), /Somente o dono/);
  assert.equal(backend.calls.length, 1);
});

test('papel aplicado com resposta perdida é reconciliado sem repetir o RPC', async () => {
  const backend = new FakeAdminBackend();
  backend.rpcOverride = async (name, args) => {
    if (name !== 'manage_club_member') throw new Error(`RPC inesperado ${name}`);
    backend.roles.set(String(args?.target_user), args?.action === 'admin' ? 'admin' : 'member');
    return { data: null, error: new Error('resposta perdida') };
  };
  const client = adminClient(backend);
  const input = { userId: 'admin-a', isDemo: false, targetUserId: 'member-b', role: 'admin' as const };

  assert.deepEqual(await client.setUserRole(input), {
    targetUserId: 'member-b',
    role: 'admin',
    outcome: 'reconciled',
  });
  assert.deepEqual(await client.setUserRole(input), {
    targetUserId: 'member-b',
    role: 'admin',
    outcome: 'reconciled',
  });
  assert.equal(backend.calls.filter(call => call.name === 'manage_club_member').length, 1);
});

test('prévia de undo alterada por outra sessão bloqueia a confirmação', async () => {
  const backend = new FakeAdminBackend();
  backend.changes = [change()];
  backend.undoPreview = preview();
  const client = adminClient(backend);
  const shown = await client.previewClubGameUndo({ userId: 'admin-a', isDemo: false, eventId: 'event-1' });
  assert.deepEqual(shown, preview());
  assert.deepEqual(backend.calls.find(call => call.name === 'scoped_cycle_undo_preview'), {
    name: 'scoped_cycle_undo_preview',
    args: { change_event_id: 'event-1' },
  });

  backend.undoPreview = preview({ comments: 9, blocked: true });
  await assert.rejects(client.undoClubGameChange({
    userId: 'admin-a',
    isDemo: false,
    preview: shown as ClubGameUndoPreview,
    forceDelete: true,
  }), /A prévia mudou/);
  assert.equal(backend.calls.filter(call => call.name === 'scoped_cycle_undo').length, 0);
});

test('undo recusado pelo servidor (participação dos membros) não chama o RPC', async () => {
  const backend = new FakeAdminBackend();
  backend.changes = [change()];
  backend.undoPreview = preview({ comments: 2, blocked: true });
  const client = adminClient(backend);
  const shown = await client.previewClubGameUndo({ userId: 'admin-a', isDemo: false, eventId: 'event-1' });
  assert.equal(shown?.blocked, true);
  await assert.rejects(client.undoClubGameChange({
    userId: 'admin-a',
    isDemo: false,
    preview: shown as ClubGameUndoPreview,
    forceDelete: true,
  }), /participação dos membros/);
  assert.equal(backend.calls.filter(call => call.name === 'scoped_cycle_undo').length, 0);
});

test('chamadas concorrentes de avanço compartilham uma única transação', async () => {
  const backend = new FakeAdminBackend();
  let release: ((value: QueryResult) => void) | undefined;
  backend.rpcOverride = async name => {
    if (name !== 'set_scoped_club_game') throw new Error(`RPC inesperado ${name}`);
    return new Promise<QueryResult>(resolve => {
      release = value => {
        backend.active = { id: 'cycle-2026-10', month: '2026-10', game_id: 'game-new', started_at: '2026-09-10T10:00:00.000Z' };
        backend.changes = [change()];
        resolve(value);
      };
    });
  };
  const client = adminClient(backend);
  const changePreview = await client.previewClubGameChange({ userId: 'admin-a', isDemo: false, gameId: 'game-new', mode: 'next' });
  assert.equal(changePreview.targetMonth, '2026-10');
  const input = { userId: 'admin-a', isDemo: false, preview: changePreview };
  const first = client.setClubGame(input);
  const second = client.setClubGame(input);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(backend.calls.filter(call => call.name === 'set_scoped_club_game').length, 1);
  assert.deepEqual(backend.calls.find(call => call.name === 'set_scoped_club_game'), {
    name: 'set_scoped_club_game',
    args: { target_club: CLUB, selected_game_id: 'game-new', mode: 'next' },
  });
  release?.({ data: { month: '2026-10', undo_event_id: 'event-1', cycle_id: 'cycle-2026-10' }, error: null });
  assert.deepEqual(await Promise.all([first, second]), [
    { month: '2026-10', gameId: 'game-new', status: 'active', undoEventId: 'event-1', outcome: 'applied' },
    { month: '2026-10', gameId: 'game-new', status: 'active', undoEventId: 'event-1', outcome: 'applied' },
  ]);
});

test('primeiro ciclo de um clube abre no mês atual em qualquer modo', async () => {
  const backend = new FakeAdminBackend();
  backend.active = null;
  const client = adminClient(backend, { now: () => new Date('2026-11-20T12:00:00.000Z') });
  for (const mode of ['current', 'next'] as const) {
    const changePreview = await client.previewClubGameChange({ userId: 'admin-a', isDemo: false, gameId: 'hades', mode });
    assert.equal(changePreview.targetMonth, '2026-11');
    assert.equal(changePreview.activeCycle, null);
  }
});

test('resposta perdida de avanço é reconciliada antes de uma repetição', async () => {
  const backend = new FakeAdminBackend();
  backend.rpcOverride = async (name) => {
    if (name !== 'set_scoped_club_game') throw new Error(`RPC inesperado ${name}`);
    backend.active = { id: 'cycle-2026-10', month: '2026-10', game_id: 'game-new', started_at: '2026-09-10T10:00:00.000Z' };
    backend.changes = [change()];
    return { data: null, error: new Error('resposta perdida') };
  };
  const client = adminClient(backend);
  const changePreview = await client.previewClubGameChange({ userId: 'admin-a', isDemo: false, gameId: 'game-new', mode: 'next' });
  const input = { userId: 'admin-a', isDemo: false, preview: changePreview };

  assert.deepEqual(await client.setClubGame(input), {
    month: '2026-10',
    gameId: 'game-new',
    status: 'active',
    undoEventId: 'event-1',
    outcome: 'reconciled',
  });
  assert.deepEqual(await client.setClubGame(input), {
    month: '2026-10',
    gameId: 'game-new',
    status: 'active',
    undoEventId: 'event-1',
    outcome: 'reconciled',
  });
  assert.equal(backend.calls.filter(call => call.name === 'set_scoped_club_game').length, 1);
});

test('baseline de ciclo divergente exige uma nova prévia', async () => {
  const backend = new FakeAdminBackend();
  const client = adminClient(backend);
  const changePreview = await client.previewClubGameChange({ userId: 'admin-a', isDemo: false, gameId: 'game-new', mode: 'next' });
  backend.active = { ...backend.active as NonNullable<typeof backend.active>, game_id: 'game-other' };

  await assert.rejects(client.setClubGame({ userId: 'admin-a', isDemo: false, preview: changePreview }), /O ciclo mudou desde a prévia/);
  assert.equal(backend.calls.filter(call => call.name === 'set_scoped_club_game').length, 0);
});

test('undo aplicado informa o ciclo restaurado e a próxima decisão desfazível', async () => {
  const backend = new FakeAdminBackend();
  backend.active = { id: 'cycle-2026-10', month: '2026-10', game_id: 'game-new', started_at: '2026-09-10T10:00:00.000Z' };
  backend.changes = [
    change(),
    change({ id: 'event-previous', month: '2026-09', game: 'game-old', before_cycle: null, created_at: '2026-09-01T10:00:00.000Z' }),
  ];
  backend.undoPreview = preview();
  backend.rpcOverride = async (name) => {
    if (name === 'scoped_cycle_undo_preview') return { data: backend.undoPreview, error: null };
    if (name !== 'scoped_cycle_undo') throw new Error(`RPC inesperado ${name}`);
    backend.changes[0].reverted_at = '2026-09-10T12:00:00.000Z';
    backend.active = { id: 'cycle-2026-09', month: '2026-09', game_id: 'game-old', started_at: '2026-09-01T00:00:00.000Z' };
    return { data: { redo_event_id: 'event-1', redo_expires_at: '2026-09-10T12:05:00.000Z' }, error: null };
  };
  const client = adminClient(backend);

  assert.deepEqual(await client.undoClubGameChange({ userId: 'admin-a', isDemo: false, preview: preview(), forceDelete: true }), {
    status: 'active',
    month: '2026-09',
    redoEventId: 'event-1',
    previousUndoEventId: 'event-previous',
    redoExpiresAt: '2026-09-10T12:05:00.000Z',
    outcome: 'applied',
  });
  assert.deepEqual(backend.calls.find(call => call.name === 'scoped_cycle_undo'), {
    name: 'scoped_cycle_undo',
    args: { change_event_id: 'event-1', force_delete: true },
  });
});

test('resposta perdida de undo é reconciliada pelo evento e ciclo atuais', async () => {
  const backend = new FakeAdminBackend();
  backend.active = { id: 'cycle-2026-10', month: '2026-10', game_id: 'game-new', started_at: '2026-09-10T10:00:00.000Z' };
  backend.changes = [
    change(),
    change({ id: 'event-previous', month: '2026-09', game: 'game-old', before_cycle: null, created_at: '2026-09-01T10:00:00.000Z' }),
  ];
  backend.undoPreview = preview();
  backend.rpcOverride = async (name) => {
    if (name === 'scoped_cycle_undo_preview') return { data: backend.undoPreview, error: null };
    if (name !== 'scoped_cycle_undo') throw new Error(`RPC inesperado ${name}`);
    backend.changes[0].reverted_at = '2026-09-10T12:00:00.000Z';
    backend.active = { id: 'cycle-2026-09', month: '2026-09', game_id: 'game-old', started_at: '2026-09-01T00:00:00.000Z' };
    return { data: null, error: new Error('resposta perdida') };
  };
  const client = adminClient(backend);

  assert.deepEqual(await client.undoClubGameChange({
    userId: 'admin-a',
    isDemo: false,
    preview: preview(),
    forceDelete: true,
  }), {
    month: '2026-09',
    status: 'active',
    redoEventId: 'event-1',
    previousUndoEventId: 'event-previous',
    redoExpiresAt: '2026-09-10T12:05:00.000Z',
    outcome: 'reconciled',
  });
  assert.equal(backend.calls.filter(call => call.name === 'scoped_cycle_undo').length, 1);
});

test('resposta perdida de redo recupera o novo evento de undo', async () => {
  const backend = new FakeAdminBackend();
  backend.active = { id: 'cycle-2026-09', month: '2026-09', game_id: 'game-old', started_at: '2026-09-01T00:00:00.000Z' };
  backend.changes = [change({ reverted_at: '2026-09-10T12:00:00.000Z' })];
  backend.rpcOverride = async (name) => {
    if (name !== 'scoped_cycle_redo') throw new Error(`RPC inesperado ${name}`);
    backend.changes[0].reverted_at = null;
    backend.changes.unshift(change({ id: 'event-2', created_at: '2026-09-10T12:01:00.000Z' }));
    backend.active = { id: 'cycle-2026-10', month: '2026-10', game_id: 'game-new', started_at: '2026-09-10T12:01:00.000Z' };
    return { data: null, error: new Error('resposta perdida') };
  };
  const client = adminClient(backend);

  assert.deepEqual(await client.redoClubGameChange({ userId: 'admin-a', isDemo: false, eventId: 'event-1' }), {
    month: '2026-10',
    gameId: 'game-new',
    status: 'active',
    undoEventId: 'event-2',
    outcome: 'reconciled',
  });
  assert.equal(backend.calls.filter(call => call.name === 'scoped_cycle_redo').length, 1);
  assert.equal((await client.redoClubGameChange({ userId: 'admin-a', isDemo: false, eventId: 'event-1' })).undoEventId, 'event-2');
  assert.equal(backend.calls.filter(call => call.name === 'scoped_cycle_redo').length, 1);
});

test('redo aplicado devolve o jogo da decisão e o novo evento de undo', async () => {
  const backend = new FakeAdminBackend();
  backend.changes = [change({ reverted_at: '2026-09-10T12:00:00.000Z' })];
  backend.rpcOverride = async (name) => {
    if (name !== 'scoped_cycle_redo') throw new Error(`RPC inesperado ${name}`);
    return { data: { month: '2026-10', undo_event_id: 'event-2', cycle_id: 'cycle-2026-10' }, error: null };
  };
  const client = adminClient(backend);
  assert.deepEqual(await client.redoClubGameChange({ userId: 'admin-a', isDemo: false, eventId: 'event-1' }), {
    month: '2026-10',
    gameId: 'game-new',
    status: 'active',
    undoEventId: 'event-2',
    outcome: 'applied',
  });
});

test('janela de redo continua sob autoridade do RPC', async () => {
  const backend = new FakeAdminBackend();
  backend.changes = [change({ reverted_at: '2020-01-01T00:00:00.000Z' })];
  const client = adminClient(backend, { now: () => new Date('2030-01-01T00:00:00.000Z') });

  await assert.rejects(client.redoClubGameChange({ userId: 'admin-a', isDemo: false, eventId: 'event-1' }), /O prazo para refazer esta decisão expirou/);
  assert.deepEqual(backend.calls.find(call => call.name === 'scoped_cycle_redo'), {
    name: 'scoped_cycle_redo',
    args: { change_event_id: 'event-1' },
  });
});

test('demo mantém avanço, undo, redo e expiração no mesmo escopo', async () => {
  let now = new Date('2026-09-10T12:00:00.000Z');
  const ids = ['demo-event-1', 'demo-event-2'];
  const client = createAdminDataClient({
    demo: new DemoStore(),
    demoScope: 'epoch-7',
    now: () => now,
    randomId: () => ids.shift() || 'unexpected-id',
  });
  const changePreview = await client.previewClubGameChange({ userId: 'demo-user', isDemo: true, gameId: 'game-new', mode: 'next' });
  const changed = await client.setClubGame({ userId: 'demo-user', isDemo: true, preview: changePreview });
  assert.deepEqual(changed, {
    month: changePreview.targetMonth,
    gameId: 'game-new',
    status: 'active',
    undoEventId: 'demo-event-1',
    outcome: 'applied',
  });
  const undoPreview = await client.previewClubGameUndo({ userId: 'demo-user', isDemo: true, eventId: 'demo-event-1' });
  const undone = await client.undoClubGameChange({ userId: 'demo-user', isDemo: true, preview: undoPreview as ClubGameUndoPreview, forceDelete: true });
  assert.equal(undone.redoExpiresAt, '2026-09-10T12:05:00.000Z');
  const redone = await client.redoClubGameChange({ userId: 'demo-user', isDemo: true, eventId: 'demo-event-1' });
  assert.deepEqual(redone, {
    month: changePreview.targetMonth,
    gameId: 'game-new',
    status: 'active',
    undoEventId: 'demo-event-2',
    outcome: 'applied',
  });

  const replayPreview = await client.previewClubGameUndo({ userId: 'demo-user', isDemo: true, eventId: 'demo-event-2' });
  await client.undoClubGameChange({ userId: 'demo-user', isDemo: true, preview: replayPreview as ClubGameUndoPreview, forceDelete: true });
  now = new Date('2026-09-10T12:05:00.001Z');
  await assert.rejects(client.redoClubGameChange({ userId: 'demo-user', isDemo: true, eventId: 'demo-event-2' }), /prazo para refazer/);
});


test('desfazer depois de refazer só oferece a decisão anterior real do mesmo ciclo', async () => {
  let minute = 0;
  const ids = ['event-a', 'event-b', 'event-b-redo'];
  const client = createAdminDataClient({ demo: new DemoStore(), demoScope: 'epoch-9', now: () => new Date(Date.UTC(2026, 8, 10, 12, minute++)), randomId: () => ids.shift() || 'unexpected-id' });
  const scope = { userId: 'demo-user', isDemo: true };
  const opened = await client.setClubGame({ ...scope, preview: await client.previewClubGameChange({ ...scope, gameId: 'game-a', mode: 'next' }) });
  assert.equal(opened.undoEventId, 'event-a');
  const swapped = await client.setClubGame({ ...scope, preview: await client.previewClubGameChange({ ...scope, gameId: 'game-b', mode: 'current' }) });
  assert.equal(swapped.undoEventId, 'event-b');

  const first = await client.previewClubGameUndo({ ...scope, eventId: 'event-b' });
  assert.ok(first);
  const undone = await client.undoClubGameChange({ ...scope, preview: first, forceDelete: false });
  assert.equal(undone.previousUndoEventId, 'event-a');
  const redone = await client.redoClubGameChange({ ...scope, eventId: 'event-b' });
  assert.equal(redone.undoEventId, 'event-b-redo');

  const again = await client.previewClubGameUndo({ ...scope, eventId: 'event-b-redo' });
  assert.ok(again);
  const undoneAgain = await client.undoClubGameChange({ ...scope, preview: again, forceDelete: false });
  assert.equal(undoneAgain.redoEventId, 'event-b-redo');
  assert.equal(undoneAgain.previousUndoEventId, 'event-a');
});

test('demo publica mudanças administrativas para os leitores do app e restaura o estado ao sair', async () => {
  const demo = new DemoStore();
  const reader = createDataClient({ demo });
  const admin = createAdminDataClient({ demo, randomId: () => 'demo-cycle-change' });
  const scope = { userId: 'demo-user', isDemo: true };
  const initial = await reader.readCycles(true);
  const preview = await admin.previewClubGameChange({ ...scope, gameId: 'celeste', mode: 'next' });
  const changed = await admin.setClubGame({ ...scope, preview });
  const after = await reader.readCycles(true);
  assert.equal(after.activeMonth, changed.month);
  assert.equal(after.cycles.find(cycle => cycle.month === initial.activeMonth)?.status, 'closed');
  assert.equal((await reader.readGameOfMonth({ ...scope, month: changed.month }))?.title, 'Celeste');
  assert.equal((await reader.readGameOfMonth({ ...scope, month: initial.activeMonth }))?.title, 'Hades');

  const undoPreview = await admin.previewClubGameUndo({ ...scope, eventId: changed.undoEventId! });
  await admin.undoClubGameChange({ ...scope, preview: undoPreview!, forceDelete: true });
  assert.equal((await reader.readCycles(true)).activeMonth, initial.activeMonth);
  await admin.redoClubGameChange({ ...scope, eventId: changed.undoEventId! });
  assert.equal((await reader.readCycles(true)).activeMonth, changed.month);

  await admin.setUserRole({ ...scope, targetUserId: 'bia', role: 'admin' });
  await admin.setUserRole({ ...scope, targetUserId: 'demo-user', role: 'member' });
  assert.equal((await reader.readSessionProfile('demo-user', true)).isAdmin, false);
  assert.equal((await reader.readSessionProfile('bia', true)).isAdmin, true);
  reader.resetDemo();
  assert.equal((await reader.readCycles(true)).activeMonth, initial.activeMonth);
  assert.equal((await reader.readSessionProfile('demo-user', true)).isAdmin, true);
  assert.equal((await reader.readSessionProfile('bia', true)).isAdmin, false);
});
