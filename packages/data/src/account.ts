import { enabledOAuthProviders, type OAuthProvider } from '@clube-do-jogo/domain';
import { ApiError, readApiJson, type ApiTransport } from './api';
import { apiRoutes, type AccountExportResponse } from './api-contracts';
import type { DatabasePort } from './port';
import type { DataSupabaseClient } from './supabase';

export interface AccountSession {
  id: string;
  created_at: string;
  user_agent: string | null;
  current: boolean;
}

function accountSession(value: unknown): AccountSession[] {
  if (!value || typeof value !== 'object') return [];
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.created_at !== 'string') return [];
  return [{ id: row.id, created_at: row.created_at, user_agent: typeof row.user_agent === 'string' ? row.user_agent : null, current: row.current === true }];
}

export async function listOwnSessions(supabase: DatabasePort): Promise<AccountSession[]> {
  const { data, error } = await supabase.rpc('list_own_sessions');
  if (error) throw error;
  return (Array.isArray(data) ? data : []).flatMap(accountSession);
}

export async function endOtherSessions(supabase: DataSupabaseClient): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: 'others' });
  if (error) throw error;
}

export interface BlockedPerson {
  id: string;
  name: string | null;
}

export async function fetchBlockedPeople(supabase: DatabasePort, userId: string): Promise<BlockedPerson[]> {
  const { data, error } = await supabase.from('user_blocks').select('blocked_user_id').eq('user_id', userId);
  if (error) throw error;
  const ids = (data ?? []).map((row) => row.blocked_user_id);
  if (!ids.length) return [];
  const { data: people, error: peopleError } = await supabase.from('profiles').select('id,name').in('id', ids).order('name');
  const named = peopleError ? [] : (people ?? []).map((person) => ({ id: person.id, name: person.name }));
  return [...named, ...ids.filter((id) => !named.some((person) => person.id === id)).map((id) => ({ id, name: null }))];
}

export type AccountDeletionRequest = 'requested' | 'already-requested';

export async function requestAccountDeletion(supabase: DatabasePort, userId: string): Promise<AccountDeletionRequest> {
  const { error } = await supabase.from('account_deletion_requests').insert({ user_id: userId });
  if (error?.code === '23505') return 'already-requested';
  if (error) throw error;
  return 'requested';
}

export type CredentialChange = 'done' | 'reauthentication-needed';

function needsReauthentication(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === 'reauthentication_needed');
}

export async function changePassword(supabase: DataSupabaseClient, password: string, nonce?: string): Promise<CredentialChange> {
  const { error } = await supabase.auth.updateUser({ password, ...(nonce ? { nonce } : {}) });
  if (needsReauthentication(error)) return 'reauthentication-needed';
  if (error) throw error;
  return 'done';
}

export async function sendReauthenticationCode(supabase: DataSupabaseClient): Promise<void> {
  const { error } = await supabase.auth.reauthenticate();
  if (error) throw error;
}

export async function changeEmail(supabase: DataSupabaseClient, email: string, redirectTo: string): Promise<CredentialChange> {
  const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: redirectTo });
  if (needsReauthentication(error)) return 'reauthentication-needed';
  if (error) throw error;
  return 'done';
}

export async function fetchAccountExport(transport: ApiTransport): Promise<AccountExportResponse> {
  return readApiJson<AccountExportResponse>(transport, apiRoutes.accountExport.path, { method: apiRoutes.accountExport.method, cache: 'no-store' });
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export async function fetchEnabledOAuthProviders(
  config: { url: string; key: string },
  request: typeof fetch = fetch,
): Promise<OAuthProvider[]> {
  const response = await request(`${config.url}/auth/v1/settings`, { headers: { apikey: config.key } });
  if (!response.ok) return [];
  return enabledOAuthProviders((await response.json()) as { external?: Record<string, boolean> } | null);
}
