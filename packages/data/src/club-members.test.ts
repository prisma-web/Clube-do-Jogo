import assert from 'node:assert/strict';
import test from 'node:test';
import { demoProfiles } from '@clube-do-jogo/domain/demo';
import { demoClubMembers, manageClubMember, readClubMembers } from './club-members';
import type { DataSupabaseClient } from './supabase';

const clubId = '00000000-0000-4000-8000-0000000000c1';

const ABSENT = { code: 'PGRST202', message: 'Could not find the function' };

function fake(rows: Record<string, unknown>[], profiles: Record<string, unknown>[], list: { data?: unknown; error?: unknown } = { error: ABSENT }) {
  const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
  const query = (table: string, data: unknown) => {
    const chain: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'in']) {
      chain[op] = (...args: unknown[]) => {
        calls.push({ table, op, args });
        return chain;
      };
    }
    chain.then = (resolve: (value: unknown) => void) => resolve({ data, error: null });
    return chain;
  };
  const rpcCalls: Array<{ name: string; args: unknown }> = [];
  const supabase = {
    from: (table: string) => query(table, table === 'profiles' ? profiles : rows),
    rpc: async (name: string, args: unknown) => {
      rpcCalls.push({ name, args });
      if (name === 'club_member_list') return { data: list.data ?? null, error: list.error ?? null };
      return { data: null, error: null };
    },
  } as unknown as DataSupabaseClient;
  return { supabase, calls, rpcCalls };
}

test('membros: uma só chamada traz papéis e perfis, na ordem de exibição', async () => {
  const { supabase, calls, rpcCalls } = fake([], [], {
    data: [
      { user_id: 'u-zeca', role: 'member', status: 'active', name: 'Zeca', avatar_url: null, avatar_crop: null },
      { user_id: 'u-ana', role: 'member', status: 'banned', name: 'Ana', avatar_url: 'a.png', avatar_crop: null },
      { user_id: 'u-caio', role: 'owner', status: 'active', name: null, avatar_url: null, avatar_crop: null },
    ],
  });
  const members = await readClubMembers(supabase, clubId, true);
  assert.deepEqual(rpcCalls, [{ name: 'club_member_list', args: { target_club: clubId, include_banned: true } }]);
  assert.deepEqual(calls, []);
  assert.deepEqual(members, [
    { user_id: 'u-caio', role: 'owner', status: 'active', name: 'Membro', avatar_url: null, avatar_crop: null },
    { user_id: 'u-ana', role: 'member', status: 'banned', name: 'Ana', avatar_url: 'a.png', avatar_crop: null },
    { user_id: 'u-zeca', role: 'member', status: 'active', name: 'Zeca', avatar_url: null, avatar_crop: null },
  ]);
});

test('membros: um erro da chamada única não cai nas duas leituras', async () => {
  const { supabase, calls } = fake([], [], { error: { code: '42501', message: 'permission denied' } });
  await assert.rejects(readClubMembers(supabase, clubId, false), (error: { code?: string }) => error.code === '42501');
  assert.deepEqual(calls, []);
});

test('membros, antes da chamada única existir: quem administra também lê os banidos; dono e admins vêm antes, depois por nome', async () => {
  const { supabase, calls } = fake(
    [
      { user_id: 'u-zeca', role: 'member', status: 'active' },
      { user_id: 'u-ana', role: 'member', status: 'banned' },
      { user_id: 'u-bia', role: 'admin', status: 'active' },
      { user_id: 'u-caio', role: 'owner', status: 'active' },
    ],
    [
      { id: 'u-zeca', name: 'Zeca', avatar_url: null, avatar_crop: null },
      { id: 'u-ana', name: 'Ana', avatar_url: 'a.png', avatar_crop: null },
      { id: 'u-bia', name: 'Bia', avatar_url: null, avatar_crop: null },
    ],
  );
  const members = await readClubMembers(supabase, clubId, true);
  assert.deepEqual(members.map(member => [member.user_id, member.role, member.name]), [
    ['u-caio', 'owner', 'Membro'],
    ['u-bia', 'admin', 'Bia'],
    ['u-ana', 'member', 'Ana'],
    ['u-zeca', 'member', 'Zeca'],
  ]);
  assert.deepEqual(calls.find(call => call.table === 'club_memberships' && call.op === 'in')?.args, ['status', ['active', 'banned']]);
  assert.deepEqual(calls.find(call => call.table === 'club_memberships' && call.op === 'eq')?.args, ['club_id', clubId]);
});

test('membros, antes da chamada única existir: quem não administra lê só os ativos', async () => {
  const { supabase, calls } = fake([], []);
  assert.deepEqual(await readClubMembers(supabase, clubId, false), []);
  assert.deepEqual(calls.find(call => call.op === 'in')?.args, ['status', ['active']]);
  assert.equal(calls.some(call => call.table === 'profiles'), false);
});

test('membros: a ação vai pelo RPC do clube', async () => {
  const { supabase, rpcCalls } = fake([], []);
  await manageClubMember(supabase, clubId, 'u-bia', 'leave');
  assert.deepEqual(rpcCalls, [{ name: 'manage_club_member', args: { target_club: clubId, target_user: 'u-bia', action: 'leave' } }]);
});

test('membros na demonstração: quem está usando é o dono', () => {
  const members = demoClubMembers(demoProfiles[1].id);
  assert.equal(members.length, demoProfiles.length);
  assert.equal(members.find(member => member.user_id === demoProfiles[1].id)?.role, 'owner');
  assert.ok(members.filter(member => member.user_id !== demoProfiles[1].id).every(member => member.role === 'member'));
});
