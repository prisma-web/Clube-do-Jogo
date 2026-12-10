import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLUB_SETTINGS_DEFAULTS,
  canArchiveClub,
  canCreateInvite,
  canManageClub,
  appDistribution,
  appSellsPremium,
  canResumePurchase,
  clubCycleTimeLeft,
  clubMembersCount,
  clubNameError,
  clubPlanEndLabel,
  clubPlanUsage,
  clubReportReady,
  clubSettingsChanged,
  clubSettingsFromRow,
  clubSettingsUpdate,
  clubSettingsValid,
  clubSlug,
  formatCents,
  normalizeClubName,
  opensSecretVotes,
  premiumOfferLabel,
  purchaseTitle,
  reportTargetOptions,
  timezoneLabel,
  withReportResolved,
  type ClubSettingsForm,
} from './club-admin';

const saved: ClubSettingsForm = { ...CLUB_SETTINGS_DEFAULTS, secret: true };

test('role gates match the server: owner and admin manage, only the owner archives', () => {
  assert.deepEqual((['owner', 'admin', 'member', null, undefined] as const).map(canManageClub), [true, true, false, false, false]);
  assert.deepEqual((['owner', 'admin', 'member', null] as const).map(canArchiveClub), [true, false, false, false]);
});

test('members invite only when the club turned member invites on; managers always invite', () => {
  assert.equal(canCreateInvite(true, false), true);
  assert.equal(canCreateInvite(false, false), false);
  assert.equal(canCreateInvite(false, true), true);
  assert.equal(canCreateInvite(false, null), false, 'an unknown setting (failed or missing query) never lets a member invite, as SQL coalesces it to false');
  assert.equal(canCreateInvite(false, undefined), false);
  assert.equal(canCreateInvite(true, null), true);
});

test('settings: only valid, changed forms can be saved', () => {
  assert.equal(clubSettingsChanged(saved, saved), false);
  assert.equal(clubSettingsChanged({ ...saved, days: 45 }, saved), true);
  assert.equal(clubSettingsChanged({ ...saved, days: 6 }, saved), false, 'out of range never enables Salvar');
  assert.equal(clubSettingsChanged({ ...saved, days: 45 }, null), false, 'not loaded yet');
  assert.equal(clubSettingsValid({ ...saved, votes: 11 }), false);
  assert.equal(clubSettingsValid({ ...saved, votes: 10, days: 90 }), true);
});

test('settings update sends secret_voting only when it changed', () => {
  assert.deepEqual(clubSettingsUpdate({ ...saved, days: 40 }, saved), {
    vote_limit: 3,
    vote_limit_custom: false,
    cycle_days: 40,
    timezone: 'America/Fortaleza',
    member_invites: true,
  });
  assert.equal(clubSettingsUpdate({ ...saved, secret: false }, saved).secret_voting, false);
  assert.equal(opensSecretVotes(false, saved), true, 'turning secret voting off asks first');
  assert.equal(opensSecretVotes(true, saved), false);
  assert.equal(opensSecretVotes(false, { ...saved, secret: false }), false);
});

test('settings rows map to the form', () => {
  assert.deepEqual(
    clubSettingsFromRow({ vote_limit: 5, vote_limit_custom: true, cycle_days: 21, timezone: 'UTC', member_invites: false, secret_voting: true }),
    { votes: 5, custom: true, days: 21, timezone: 'UTC', invites: false, secret: true },
  );
  assert.equal(timezoneLabel('America/Sao_Paulo'), 'Sao Paulo');
  assert.equal(timezoneLabel('UTC'), 'UTC');
});

test('club names and slugs', () => {
  assert.equal(normalizeClubName('  Clube   dos  Amigos '), 'Clube dos Amigos');
  assert.equal(clubNameError(' a '), 'O nome do clube precisa ter pelo menos 2 caracteres.');
  assert.equal(clubNameError('Ok'), null);
  assert.equal(clubSlug('Clube São João!', 'abcdef12-3456'), 'clube-sao-joao-abcdef12');
  assert.equal(clubSlug('Ão', 'abcdef12'), 'clube-abcdef12', 'short bases fall back to clube');
  const long = clubSlug('a'.repeat(44) + ' bcd', '12345678');
  assert.equal(long, `${'a'.repeat(44)}-12345678`, 'trimmed to 45 without a trailing dash');
});

test('club cards: time left in the cycle and member count', () => {
  const now = new Date(2026, 11, 10, 15);
  assert.equal(clubCycleTimeLeft(new Date(2026, 11, 15, 10).toISOString(), now), 'faltam 5 dias');
  assert.equal(clubCycleTimeLeft(new Date(2026, 11, 11, 1).toISOString(), now), 'termina amanhã');
  assert.equal(clubCycleTimeLeft(new Date(2026, 11, 10, 23).toISOString(), now), 'termina hoje');
  assert.equal(clubCycleTimeLeft(new Date(2026, 11, 9).toISOString(), now), null);
  assert.equal(clubCycleTimeLeft(null, now), null);
  assert.equal(clubMembersCount(1), '1 membro');
  assert.equal(clubMembersCount(12), '12 membros');
});

test('plan and purchases', () => {
  assert.equal(clubPlanUsage({ members: 60, max_members: 50 }), 1);
  assert.equal(clubPlanUsage({ members: 5, max_members: 0 }), 1);
  assert.equal(clubPlanUsage({ members: 5, max_members: 20 }), 0.25);
  assert.equal(clubPlanEndLabel({ premium: true, end: null }), null);
  assert.match(clubPlanEndLabel({ premium: true, end: '2027-01-05T12:00:00Z' }) ?? '', /^Premium até \d{2}\/\d{2}\/2027$/);
  assert.match(clubPlanEndLabel({ premium: false, end: '2027-01-05T12:00:00Z' }) ?? '', /^Premium encerrado em /);
  assert.equal(formatCents(1990).replace(/\s/g, ' '), 'R$ 19,90');
  assert.equal(premiumOfferLabel({ months: 3, priceCents: 1000 }).replace(/\s/g, ' '), '3 meses · R$ 10,00');
  assert.equal(purchaseTitle({ product: 'premium', theme_id: null, months: 6 }), 'Premium · 6 meses');
  assert.equal(purchaseTitle({ product: 'theme', theme_id: 'deluxe', months: null }, 'Deluxe'), 'Tema Deluxe');
  assert.equal(purchaseTitle({ product: 'theme', theme_id: 'gone', months: null }), 'Tema gone');
  assert.equal(canResumePurchase({ status: 'pending', product: 'premium', months: 3 }), true);
  assert.equal(canResumePurchase({ status: 'pending', product: 'theme', months: null }), false);
  assert.equal(canResumePurchase({ status: 'paid', product: 'premium', months: 3 }), false);
});

test('moderation: report rules, targets and resolution', () => {
  assert.equal(clubReportReady('  abc  '), false);
  assert.equal(clubReportReady('spam!'), true);
  assert.deepEqual(reportTargetOptions([{ id: 'me', name: 'Eu' }, { id: 'x', name: null }], 'me'), [
    { value: '', label: 'Sem membro específico' },
    { value: 'x', label: 'Membro' },
  ]);
  const data = { reports: [{ id: 'r1', reason: 'x', resolved_at: null }, { id: 'r2', reason: 'y', resolved_at: null }], events: [], members: [] };
  assert.deepEqual(withReportResolved(data, 'r2', 'now').reports.map(r => r.resolved_at), [null, 'now']);
});

test('the app sells premium only in the sideloaded Android APK', () => {
  assert.equal(appDistribution(undefined), 'apk', 'builds without the flag are the sideloaded APK');
  assert.equal(appDistribution(' Play '), 'play');
  assert.equal(appDistribution('outra'), 'apk');
  assert.equal(appSellsPremium('android', undefined), true);
  assert.equal(appSellsPremium('android', 'apk'), true);
  assert.equal(appSellsPremium('android', 'play'), false, 'Play Store builds show no purchase');
  assert.equal(appSellsPremium('ios', 'apk'), false, 'iOS never shows a purchase, whatever the flag');
  assert.equal(appSellsPremium('ios', undefined), false);
});
