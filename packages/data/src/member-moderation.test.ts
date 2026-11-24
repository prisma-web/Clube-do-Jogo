import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminDataClient } from './index';

const clubId = '00000000-0000-4000-8000-0000000000c1';
const adminId = '00000000-0000-4000-8000-000000000001';
const memberId = '00000000-0000-4000-8000-000000000002';

test('moderação remove o banimento pelo RPC, sem reativar a associação', async () => {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const membershipQuery = {
    select() { return membershipQuery; },
    eq() { return membershipQuery; },
    maybeSingle: async () => ({ data: { role: 'owner' }, error: null }),
  };
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: adminId } }, error: null }) },
    from: (table: string) => {
      assert.equal(table, 'club_memberships');
      return membershipQuery;
    },
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: null, error: null };
    },
  } as unknown as SupabaseClient;

  const result = await createAdminDataClient({ supabase, clubId }).moderateMember({
    userId: adminId,
    isDemo: false,
    targetUserId: memberId,
    action: 'unban',
  });

  assert.deepEqual(result, { targetUserId: memberId, action: 'unban', outcome: 'applied' });
  assert.deepEqual(calls, [{
    name: 'manage_club_member',
    args: { target_club: clubId, target_user: memberId, action: 'unban' },
  }]);
});
