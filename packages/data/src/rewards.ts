import type { TableChange } from './realtime';
import { createSupabaseDataPort, type DataPort, type DatabasePort, type RealtimePort } from './port';
import type { DataSupabaseClient } from './supabase';
import {
  demoGames,
  demoMonths,
  demoProgress,
} from '@clube-do-jogo/domain/demo';
import { shiftMonth } from '@clube-do-jogo/domain/dates';
import type { ClubReward, RewardGrant } from '@clube-do-jogo/domain';
import { isRewardEligibility } from '@clube-do-jogo/domain/rewards';
import type { DataScope } from './client';
import { DataError, withDataErrors } from './errors';

export type RewardsQuery = DataScope;

export interface RewardAcknowledgeInput extends RewardsQuery {
  grantId: string;
}

export interface RewardRealtimeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  grantId: string;
  userId: string | null;
  key: string;
}

export interface RewardsSubscriptionOptions extends RewardsQuery {
  onEvent(event: RewardRealtimeEvent): void;
  onStatus?(status: string): void;
}

export interface RewardsClient {
  read(input: RewardsQuery): Promise<RewardGrant[]>;
  acknowledge(input: RewardAcknowledgeInput): Promise<void>;
  subscribe(input: RewardsSubscriptionOptions): () => void;
}

export interface RewardsClientOptions {
  supabase?: DataSupabaseClient | null;
  port?: DataPort | null;
  demo?: boolean;
}

type Row = Record<string, unknown>;
type Cycle = NonNullable<RewardGrant['reward']['cycle']>;

const REWARD_SELECT = 'id, reward_id, granted_at, seen_at, reward:club_rewards(id, club_month, code, kind, name, description, theme_id, image_url, eligibility, cycle:club_cycles(month, game:games(title, image_url)))';
const DEMO_REWARD_MONTH = demoMonths[1];
const DEMO_CURRENT_MONTH_START = `${shiftMonth(DEMO_REWARD_MONTH, 1)}-01T00:00:00.000Z`;
const DEMO_REWARD_ID = 'demo-ori-reward';
const DEMO_THEME_REWARD_ID = 'demo-ori-theme';

function validateScope(input: RewardsQuery, operation: string) {
  if (!input || typeof input !== 'object') throw new DataError(operation, 'O contexto da recompensa é inválido.');
  if (typeof input.userId !== 'string' || !input.userId.trim()) throw new DataError(operation, 'A conta não foi informada.');
  if (typeof input.isDemo !== 'boolean') throw new DataError(operation, 'O modo da sessão é inválido.');
}

function validateMode(input: RewardsQuery, demo: boolean, operation: string) {
  validateScope(input, operation);
  if (input.isDemo !== demo) throw new DataError(operation, 'O modo da sessão não corresponde ao cliente de recompensas.');
}

function requiredString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function nullableString(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return value === null ? null : undefined;
  return typeof value === 'string' ? value : undefined;
}

function asObject(value: unknown): Row | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Row;
}

function relationObject(value: unknown): Row | null {
  if (Array.isArray(value)) return asObject(value[0]);
  return asObject(value);
}

function parseCycle(value: unknown): Cycle | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const row = relationObject(value);
  if (!row) return undefined;
  const month = requiredString(row.month);
  if (!month) return undefined;
  const gameRow = relationObject(row.game);
  if (!gameRow) return { month };
  const title = requiredString(gameRow.title);
  const imageUrl = nullableString(gameRow.image_url);
  if (!title || imageUrl === undefined) return { month };
  return { month, game: { title, image_url: imageUrl } };
}

function parseReward(value: unknown): (ClubReward & { cycle?: Cycle | null }) | null {
  const row = relationObject(value);
  if (!row) return null;
  const id = requiredString(row.id);
  const clubMonth = requiredString(row.club_month);
  const code = requiredString(row.code);
  const kind = row.kind;
  const name = requiredString(row.name);
  const description = nullableString(row.description);
  const themeId = nullableString(row.theme_id);
  const imageUrl = nullableString(row.image_url);
  if (!id || !clubMonth || !code || kind !== 'theme' || !name
    || description === undefined || themeId === undefined || imageUrl === undefined) return null;
  const eligibility = row.eligibility === undefined
    ? undefined
    : isRewardEligibility(row.eligibility) ? row.eligibility : null;
  if (row.eligibility !== undefined && eligibility === null) return null;
  const cycle = parseCycle(row.cycle);
  if (row.cycle !== undefined && cycle === undefined) return null;
  return {
    id,
    club_month: clubMonth,
    code,
    kind,
    name,
    description,
    theme_id: themeId,
    image_url: imageUrl,
    ...(eligibility ? { eligibility } : {}),
    ...(cycle !== undefined ? { cycle } : {}),
  };
}

function parseGrant(value: unknown): RewardGrant | null {
  const row = asObject(value);
  if (!row) return null;
  const id = requiredString(row.id);
  const rewardId = requiredString(row.reward_id);
  const grantedAt = requiredString(row.granted_at);
  const seenAt = nullableString(row.seen_at);
  const reward = parseReward(row.reward);
  if (!id || !rewardId || !grantedAt || seenAt === undefined || !reward) return null;
  return { id, reward_id: rewardId, granted_at: grantedAt, seen_at: seenAt, reward };
}

async function authenticatedDatabase(port: DataPort, userId: string, operation: string, rawSupabase?: DataSupabaseClient | null) {
  if (rawSupabase && !rawSupabase.auth) {
    throw new DataError(operation, 'Configure o Supabase para acessar suas recompensas.');
  }
  const verified = await port.auth.verifiedUserId();
  if (verified !== userId) throw new DataError(operation, 'Sua sessão não está autorizada para essa operação.');
  return port.database;
}

export async function fetchRewardGrants(database: DatabasePort, userId: string): Promise<RewardGrant[]> {
  const { data, error } = await database
    .from('user_reward_grants')
    .select(REWARD_SELECT)
    .eq('user_id', userId)
    .order('granted_at', { ascending: false });
  if (error) throw error;
  return (data || [])
    .map(parseGrant)
    .filter((grant): grant is RewardGrant => Boolean(grant));
}

export async function acknowledgeRewardGrant(database: DatabasePort, grantId: string): Promise<void> {
  const { error } = await database.rpc('acknowledge_reward_grant', { target_grant_id: grantId });
  if (error) throw error;
}

async function readRemote(port: DataPort, input: RewardsQuery, rawSupabase?: DataSupabaseClient | null): Promise<RewardGrant[]> {
  const database = await authenticatedDatabase(port, input.userId, 'ler recompensas', rawSupabase);
  return fetchRewardGrants(database, input.userId);
}

function demoEligible(userId: string) {
  return demoProgress.some(progress =>
    progress.user_id === userId
      && progress.game_id === demoGames[0]?.id
      && progress.status === 'finished',
  );
}

function demoGrant(seen: boolean): RewardGrant {
  const game = demoGames[0];
  return {
    id: DEMO_REWARD_ID,
    reward_id: DEMO_THEME_REWARD_ID,
    granted_at: new Date(Date.parse(DEMO_CURRENT_MONTH_START) - 1000).toISOString(),
    seen_at: seen ? DEMO_CURRENT_MONTH_START : null,
    reward: {
      id: DEMO_THEME_REWARD_ID,
      club_month: DEMO_REWARD_MONTH,
      code: `${DEMO_REWARD_MONTH}-theme-luminous-grove`,
      kind: 'theme',
      name: 'Tema Bosque Luminoso',
      description: 'Uma floresta noturna iluminada por espíritos e vida bioluminescente.',
      theme_id: 'luminous-grove',
      image_url: null,
      cycle: {
        month: DEMO_REWARD_MONTH,
        game: game ? { title: game.title, image_url: game.image_url } : null,
      },
    },
  };
}

function eventFromPayload(
  payload: TableChange,
  input: RewardsQuery,
): RewardRealtimeEvent | null {
  const eventType = payload.eventType;
  if (eventType !== 'INSERT' && eventType !== 'UPDATE' && eventType !== 'DELETE') return null;
  const row = asObject(eventType === 'DELETE' ? payload.old : payload.new);
  if (!row) return null;
  const grantId = requiredString(row.id);
  if (!grantId) return null;
  const userId = nullableString(row.user_id) ?? null;
  if (eventType !== 'DELETE' && userId !== input.userId) return null;
  if (userId && userId !== input.userId) return null;
  const version = [row.seen_at, row.granted_at, row.updated_at]
    .map(value => typeof value === 'string' ? value : '')
    .join(':');
  return {
    eventType,
    grantId,
    userId,
    key: `user_reward_grants:${eventType}:${grantId}:${version}`,
  };
}

function subscribeRemote(realtime: RealtimePort, input: RewardsSubscriptionOptions): () => void {
  const seen = new Set<string>();
  return realtime.watch([{ event: '*', table: 'user_reward_grants', filter: `user_id=eq.${input.userId}` }], {
    onChange: payload => {
      const event = eventFromPayload(payload, input);
      if (!event || seen.has(event.key)) return;
      seen.add(event.key);
      if (seen.size > 500) seen.delete(seen.values().next().value as string);
      input.onEvent(event);
    },
    onStatus: status => input.onStatus?.(status),
  });
}

export function createRewardsClient(options: RewardsClientOptions = {}): RewardsClient {
  const demo = options.demo === true;
  const port = options.port ?? (options.supabase ? createSupabaseDataPort(options.supabase) : null);
  const rawSupabase = options.port ? null : options.supabase;
  const seenDemoGrants = new Set<string>();
  const read = (input: RewardsQuery) => {
    validateMode(input, demo, 'ler recompensas');
    if (demo) return Promise.resolve(demoEligible(input.userId) ? [demoGrant(seenDemoGrants.has(input.userId))] : []);
    if (!port) return Promise.reject(new DataError('ler recompensas', 'Configure o Supabase para acessar suas recompensas.'));
    return withDataErrors('ler recompensas', 'Não foi possível carregar suas recompensas.', () => readRemote(port, input, rawSupabase));
  };
  const acknowledge = (input: RewardAcknowledgeInput) => {
    validateMode(input, demo, 'reconhecer recompensa');
    if (typeof input.grantId !== 'string' || !input.grantId.trim()) {
      return Promise.reject(new DataError('reconhecer recompensa', 'A recompensa não foi informada.'));
    }
    if (demo) {
      if (!demoEligible(input.userId) || input.grantId !== DEMO_REWARD_ID) {
        return Promise.reject(new DataError('reconhecer recompensa', 'Recompensa não encontrada.'));
      }
      seenDemoGrants.add(input.userId);
      return Promise.resolve();
    }
    if (!port) return Promise.reject(new DataError('reconhecer recompensa', 'Configure o Supabase para acessar suas recompensas.'));
    return withDataErrors('reconhecer recompensa', 'Não foi possível reconhecer a recompensa.', async () => {
      const database = await authenticatedDatabase(port, input.userId, 'reconhecer recompensa', rawSupabase);
      await acknowledgeRewardGrant(database, input.grantId);
    });
  };
  const subscribe = (input: RewardsSubscriptionOptions) => {
    validateMode(input, demo, 'assinar recompensas');
    if (demo) return () => undefined;
    if (!port) return () => undefined;
    return subscribeRemote(port.realtime, input);
  };
  return { read, acknowledge, subscribe };
}
