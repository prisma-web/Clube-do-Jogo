import { normalizeAvatarCrop, type AvatarCrop, type ClubMeetingSummary } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';
import { DataError, withDataErrors } from './errors';

export type ClubRole = 'owner' | 'admin' | 'member';

export interface ClubMembership {
  id: string;
  name: string;
  slug: string;
  role: ClubRole;
  joinedAt: string;
  art?: number | null;
  pictureVersion?: string | null;
}

export interface ClubPicture {
  url: string;
  crop: AvatarCrop | null;
}

function isClubRole(value: unknown): value is ClubRole {
  return value === 'owner' || value === 'admin' || value === 'member';
}

export function isClubManager(role: ClubRole | null | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

function membershipFromRow(value: unknown): ClubMembership | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const club = Array.isArray(row.clubs) ? row.clubs[0] : row.clubs;
  if (!club || typeof club !== 'object') return null;
  const { id, name, slug } = club as Record<string, unknown>;
  if (typeof id !== 'string' || typeof name !== 'string' || typeof slug !== 'string') return null;
  if (!isClubRole(row.role) || typeof row.joined_at !== 'string') return null;
  const settings = (club as Record<string, unknown>).club_settings;
  const own = (Array.isArray(settings) ? settings[0] : settings) as { art?: unknown; picture_updated_at?: unknown } | null | undefined;
  return {
    id,
    name,
    slug,
    role: row.role,
    joinedAt: row.joined_at,
    art: typeof own?.art === 'number' ? own.art : null,
    pictureVersion: typeof own?.picture_updated_at === 'string' ? own.picture_updated_at : null,
  };
}

export const LEGACY_CLUB_ID = '00000000-0000-4000-8000-000000000001';

export async function readActiveMemberIds(client: DataSupabaseClient, clubId: string): Promise<string[]> {
  const { data, error } = await client.from('club_memberships')
    .select('user_id')
    .eq('club_id', clubId)
    .eq('status', 'active');
  if (error) throw error;
  return ((data || []) as Array<{ user_id: string }>).map(row => row.user_id);
}

export interface PlayedCycleRow {
  month: string;
  game_id: string;
  status: 'active' | 'closed';
  started_at: string | null;
  closed_at: string | null;
}

export function playedCycleRows(rows: ReadonlyArray<{ month: string; game_id: string | null; status: string; started_at: string | null; closed_at: string | null }>): PlayedCycleRow[] {
  return rows.flatMap(row => row.game_id
    ? [{ month: row.month, game_id: row.game_id, status: row.status === 'active' ? 'active' as const : 'closed' as const, started_at: row.started_at, closed_at: row.closed_at }]
    : []);
}

export function sortMemberships(memberships: readonly ClubMembership[]): ClubMembership[] {
  return [...memberships].sort((left, right) =>
    right.joinedAt.localeCompare(left.joinedAt) || left.name.localeCompare(right.name, 'pt-BR') || left.id.localeCompare(right.id));
}

export async function readClubMemberships(supabase: DataSupabaseClient | null, userId: string): Promise<ClubMembership[]> {
  if (!supabase) throw new DataError('ler clubes', 'Configure o Supabase para acessar seus clubes.');
  return withDataErrors('ler clubes', 'Não foi possível carregar seus clubes.', async () => {
    const { data, error } = await supabase
      .from('club_memberships')
      .select('role, joined_at, clubs!inner(id, name, slug, archived_at, club_settings(art, picture_updated_at))')
      .eq('user_id', userId)
      .eq('status', 'active')
      .is('clubs.archived_at', null);
    if (error) throw error;
    return sortMemberships((data || []).map(membershipFromRow).filter((row): row is ClubMembership => Boolean(row)));
  });
}

export async function readClubPicture(supabase: DataSupabaseClient, clubId: string): Promise<ClubPicture | null> {
  const { data, error } = await supabase.from('club_pictures').select('image_url, image_data_url, crop').eq('club_id', clubId).maybeSingle();
  if (error) throw error;
  const url = data?.image_url || data?.image_data_url;
  return url ? { url, crop: data?.crop ? normalizeAvatarCrop(data.crop as Partial<AvatarCrop>) : null } : null;
}

export function chooseActiveClub(memberships: readonly ClubMembership[], storedClubId: string | null | undefined): ClubMembership | null {
  if (storedClubId) {
    const stored = memberships.find(club => club.id === storedClubId);
    if (stored) return stored;
  }
  return sortMemberships(memberships)[0] || null;
}

export function findClubBySlug(memberships: readonly ClubMembership[], slug: string | null | undefined): ClubMembership | null {
  if (!slug) return null;
  return memberships.find(club => club.slug === slug) || null;
}

export interface ClubCardSummary {
  club_id: string;
  members: number;
  people: Array<{ id: string; name: string | null; avatar_url: string | null; avatar_crop?: AvatarCrop | null }>;
  cycle: {
    month: string;
    started_at?: string | null;
    ends_at: string | null;
    game: { id: string; title: string; image_url: string | null } | null;
  } | null;
  playing: number;
  finished: number;
}

export function readMyClubCards(supabase: DataSupabaseClient): Promise<ClubCardSummary[]> {
  return withDataErrors('ler cartões dos clubes', 'Não foi possível carregar seus clubes.', async () => {
    const { data, error } = await supabase.rpc('my_club_cards');
    if (error) throw error;
    return (data || []) as unknown as ClubCardSummary[];
  });
}

export function readClubMeetings(supabase: DataSupabaseClient, clubId: string): Promise<ClubMeetingSummary[]> {
  return withDataErrors('ler encontros', 'Não foi possível carregar os encontros.', async () => {
    const { data, error } = await supabase.rpc('club_meetings_overview', { target_club: clubId, include_history: true });
    if (error) throw error;
    return (data || []) as unknown as ClubMeetingSummary[];
  });
}
