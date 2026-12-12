import { DEFAULT_RATING_SCALE, normalizeAvatarCrop, sortRegistros, UNDATED_DAY, type AvatarCrop, type GameLog, type GameRegistros, type GameStatus, type RatingScale, type RegistroChange } from '@clube-do-jogo/domain';
import { withDataErrors } from './errors';
import type { DataSupabaseClient, Json } from './supabase';

declare const undoToken: unique symbol;
export type RegistroUndo = { readonly [undoToken]: true };

export interface RegistroResult extends GameRegistros {
  undo: RegistroUndo | null;
}

export interface RegistroTarget {
  userId: string;
  gameId: string;
}

export interface FollowedRegistro {
  user: { id: string; name: string; avatar_url: string | null; avatar_crop: AvatarCrop };
  registro: Pick<GameLog, 'id' | 'user_id' | 'status_after' | 'played_on' | 'rating' | 'review' | 'spoiler' | 'created_at'>;
}

const FOLLOWED_LIMIT = 5;
const SAVE_FAILED = 'Não foi possível salvar o registro.';
const isMissing = (error: { code?: string } | null) => error?.code === 'PGRST202';

function result(data: Json): RegistroResult {
  const { status, logs, undo } = data as unknown as { status: GameStatus | null; logs: GameLog[]; undo: RegistroUndo | null };
  return { status, registros: sortRegistros(logs), undo };
}

export function fetchRegistros(supabase: DataSupabaseClient, { userId, gameId }: RegistroTarget): Promise<GameRegistros> {
  return withDataErrors('ler registros', 'Não foi possível carregar seus registros.', async () => {
    const [status, logs] = await Promise.all([
      supabase.from('game_statuses').select('status').eq('user_id', userId).eq('game_id', gameId).maybeSingle(),
      supabase.from('game_logs').select('*').eq('user_id', userId).eq('game_id', gameId).order('played_on', { ascending: false }),
    ]);
    if (status.error) throw status.error;
    if (logs.error) throw logs.error;
    return { status: (status.data?.status as GameStatus | undefined) ?? null, registros: sortRegistros(logs.data as unknown as GameLog[]) };
  });
}

export const FOLLOWED_REGISTROS_LIMIT = 50;

export function fetchFollowedRegistros(supabase: DataSupabaseClient, gameId: string): Promise<FollowedRegistro[]> {
  return withDataErrors('ler registros de quem você segue', 'Não foi possível carregar os registros de quem você segue.', async () => {
    const followees = await supabase.rpc('my_followee_ids');
    if (followees.error) throw followees.error;
    if (!followees.data?.length) return [];
    const logs = await supabase.from('game_logs')
      .select('id,user_id,status_after,played_on,rating,review,spoiler,created_at')
      .eq('game_id', gameId).in('user_id', followees.data).not('status_after', 'is', null)
      .order('created_at', { ascending: false }).limit(FOLLOWED_REGISTROS_LIMIT);
    if (logs.error) throw logs.error;
    const latest = new Map<string, FollowedRegistro['registro']>();
    for (const log of logs.data as FollowedRegistro['registro'][]) if (!latest.has(log.user_id)) latest.set(log.user_id, log);
    const shown = [...latest.values()].slice(0, FOLLOWED_LIMIT);
    if (!shown.length) return [];
    const people = await supabase.from('profiles').select('id,name,avatar_url,avatar_crop').in('id', shown.map(({ user_id }) => user_id));
    if (people.error) throw people.error;
    return shown.flatMap(registro => {
      const person = people.data.find(({ id }) => id === registro.user_id);
      return person ? [{ user: { ...person, name: person.name ?? 'Membro', avatar_crop: normalizeAvatarCrop(person.avatar_crop as Partial<AvatarCrop> | null) }, registro }] : [];
    });
  });
}

async function writeOldStyle(supabase: DataSupabaseClient, { userId, gameId }: RegistroTarget, change: RegistroChange): Promise<void> {
  const { id, status_after, started_on, played_on, rating, rating_details, review, spoiler, platform, visibility } = change;
  if (!visibility && status_after) {
    const { error } = await supabase.from('game_statuses').upsert({ user_id: userId, game_id: gameId, status: status_after }, { onConflict: 'user_id,game_id' });
    if (error) throw error;
    return;
  }
  const log = { status_after, played_on: played_on ?? started_on ?? UNDATED_DAY, rating, rating_details: rating_details as Json | undefined, review, spoiler, platform, visibility };
  const updated = await supabase.from('game_logs').update(log).eq('id', id).select('id');
  if (updated.error) throw updated.error;
  if (updated.data.length) return;
  const { error } = await supabase.from('game_logs').insert({ ...log, id, user_id: userId, game_id: gameId });
  if (error) throw error;
}

export function saveRegistro(
  supabase: DataSupabaseClient,
  target: RegistroTarget,
  change: RegistroChange,
  expectedStatus: GameStatus | null = null,
): Promise<RegistroResult> {
  return withDataErrors('salvar registro', SAVE_FAILED, async () => {
    const { data, error } = await supabase.rpc('save_registro', {
      target_game: target.gameId,
      registro: change as unknown as Json,
      expected_status: expectedStatus ?? undefined,
    });
    if (isMissing(error)) {
      await writeOldStyle(supabase, target, change);
      return { ...await fetchRegistros(supabase, target), undo: null };
    }
    if (error) throw error;
    return result(data);
  });
}

export function removeRegistro(supabase: DataSupabaseClient, target: RegistroTarget, registroId: string): Promise<RegistroResult> {
  return withDataErrors('apagar registro', 'Não foi possível apagar o registro.', async () => {
    const { data, error } = await supabase.rpc('delete_registro', { target_game: target.gameId, target_registro: registroId });
    if (isMissing(error)) {
      const removed = await supabase.from('game_logs').delete().eq('id', registroId);
      if (removed.error) throw removed.error;
      return { ...await fetchRegistros(supabase, target), undo: null };
    }
    if (error) throw error;
    return result(data);
  });
}

export function undoRegistro(supabase: DataSupabaseClient, undo: RegistroUndo): Promise<RegistroResult> {
  return withDataErrors('desfazer', 'Não foi possível desfazer.', async () => {
    const { data, error } = await supabase.rpc('undo_registro', { undo: undo as unknown as Json });
    if (error) throw error;
    return result(data);
  });
}

export function saveWant(supabase: DataSupabaseClient, { userId, gameId }: RegistroTarget, want: boolean): Promise<void> {
  return withDataErrors('salvar Quero jogar', 'Não foi possível salvar.', async () => {
    const { error } = want
      ? await supabase.from('game_statuses').upsert({ user_id: userId, game_id: gameId, status: 'want' }, { onConflict: 'user_id,game_id', ignoreDuplicates: true })
      : await supabase.from('game_statuses').delete().eq('user_id', userId).eq('game_id', gameId).eq('status', 'want');
    if (error) throw error;
  });
}

export async function fetchRatingScale(supabase: DataSupabaseClient, userId: string): Promise<RatingScale> {
  const { data, error } = await supabase.from('account_preferences').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.rating_scale === 10 ? 10 : DEFAULT_RATING_SCALE;
}

export async function saveRatingScale(supabase: DataSupabaseClient, userId: string, scale: RatingScale): Promise<void> {
  const { error } = await supabase.from('account_preferences').upsert({ user_id: userId, rating_scale: scale });
  if (error) throw error;
}
