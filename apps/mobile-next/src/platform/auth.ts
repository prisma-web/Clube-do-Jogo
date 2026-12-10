import type { SupabaseClient } from '@supabase/supabase-js';
import { assuranceFromLevels } from '@clube-do-jogo/data';

export type AuthSignOutClient = { auth: Pick<SupabaseClient['auth'], 'signOut'> };

export async function signOutCurrentDevice(client: AuthSignOutClient): Promise<void> {
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export type AssuranceClient = { auth: { mfa: Pick<SupabaseClient['auth']['mfa'], 'getAuthenticatorAssuranceLevel'> } };

export async function mobileSessionAssured(client: AssuranceClient | null): Promise<boolean> {
  if (!client) return false;
  const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  return !error && assuranceFromLevels(data) === 'assured';
}
