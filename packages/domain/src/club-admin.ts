import type { ClubMemberRole } from './meetings';
import { dayDistance, formatNumericDay } from './when';

export function canManageClub(role: ClubMemberRole | null | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

export function canArchiveClub(role: ClubMemberRole | null | undefined): boolean {
  return role === 'owner';
}

export function canCreateInvite(manager: boolean, memberInvites: boolean | null | undefined): boolean {
  return manager || memberInvites === true;
}

export const CLUB_TIMEZONES: readonly string[] = ['America/Fortaleza', 'America/Sao_Paulo', 'America/Manaus', 'America/Rio_Branco', 'Europe/Lisbon', 'UTC'];

export function timezoneLabel(zone: string): string {
  return (zone.split('/').pop() || zone).replace('_', ' ');
}

export const CLUB_TIMEZONE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = CLUB_TIMEZONES.map(zone => ({ value: zone, label: timezoneLabel(zone) }));

export interface ClubSettingsForm {
  votes: number;
  custom: boolean;
  days: number;
  timezone: string;
  invites: boolean;
  secret: boolean;
}

export const CLUB_SETTINGS_DEFAULTS: ClubSettingsForm = { votes: 3, custom: false, days: 30, timezone: 'America/Fortaleza', invites: true, secret: false };

export const CLUB_VOTE_LIMIT_RANGE = { min: 1, max: 10 } as const;
export const CLUB_CYCLE_DAYS_RANGE = { min: 7, max: 90 } as const;

export interface ClubSettingsRow {
  vote_limit: number;
  vote_limit_custom: boolean;
  cycle_days: number;
  timezone: string;
  member_invites: boolean;
  secret_voting: boolean;
}

export function clubSettingsFromRow(row: ClubSettingsRow): ClubSettingsForm {
  return {
    votes: row.vote_limit,
    custom: row.vote_limit_custom,
    days: row.cycle_days,
    timezone: row.timezone,
    invites: row.member_invites,
    secret: row.secret_voting,
  };
}

export function clubSettingsValid(form: ClubSettingsForm): boolean {
  return (
    form.days >= CLUB_CYCLE_DAYS_RANGE.min &&
    form.days <= CLUB_CYCLE_DAYS_RANGE.max &&
    form.votes >= CLUB_VOTE_LIMIT_RANGE.min &&
    form.votes <= CLUB_VOTE_LIMIT_RANGE.max
  );
}

export function clubSettingsChanged(form: ClubSettingsForm, saved: ClubSettingsForm | null): boolean {
  if (!saved || !clubSettingsValid(form)) return false;
  return (Object.keys(CLUB_SETTINGS_DEFAULTS) as Array<keyof ClubSettingsForm>).some(key => form[key] !== saved[key]);
}

export function clubSettingsUpdate(form: ClubSettingsForm, saved: ClubSettingsForm | null): Partial<ClubSettingsRow> {
  return {
    vote_limit: form.votes,
    vote_limit_custom: form.custom,
    cycle_days: form.days,
    timezone: form.timezone,
    member_invites: form.invites,
    ...(form.secret !== saved?.secret && { secret_voting: form.secret }),
  };
}

export function opensSecretVotes(next: boolean, saved: ClubSettingsForm | null): boolean {
  return !next && Boolean(saved?.secret);
}

export const CLUB_NAME_MIN = 2;
export const CLUB_NAME_MAX = 80;

export function normalizeClubName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function clubNameError(name: string): string | null {
  return normalizeClubName(name).length < CLUB_NAME_MIN ? 'O nome do clube precisa ter pelo menos 2 caracteres.' : null;
}

export function clubSlug(name: string, suffix: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 45)
    .replace(/-$/, '');
  return `${base.length >= 3 ? base : 'clube'}-${suffix.slice(0, 8)}`;
}

export function clubCreatedMessage(name: string): string {
  return `${name} criado. Convide o pessoal!`;
}

export interface ClubCardPerson {
  id: string;
  name: string | null;
  avatar_url: string | null;
  avatar_crop?: { x: number; y: number; zoom: number } | null;
}

export interface ClubCardSummary {
  club_id: string;
  members: number;
  people: ClubCardPerson[];
  cycle: {
    month: string;
    started_at?: string | null;
    ends_at: string | null;
    game: { id: string; title: string; image_url: string | null } | null;
  } | null;
  playing: number;
  finished: number;
}

export function clubCycleTimeLeft(endsAt: string | null, now: Date = new Date()): string | null {
  if (!endsAt) return null;
  const days = dayDistance(new Date(endsAt), now);
  if (days > 1) return `faltam ${days} dias`;
  if (days === 1) return 'termina amanhã';
  if (days === 0) return 'termina hoje';
  return null;
}

export function clubMembersCount(members: number): string {
  return `${members} ${members === 1 ? 'membro' : 'membros'}`;
}

export interface ClubPlan {
  premium: boolean;
  max_members: number;
  max_votes_per_member: number | null;
  members: number;
  end: string | null;
  in_grace?: boolean;
  grace_until?: string;
}

export function clubPlanUsage(plan: Pick<ClubPlan, 'members' | 'max_members'>): number {
  return Math.min(1, plan.members / Math.max(1, plan.max_members));
}

export function clubPlanEndLabel(plan: Pick<ClubPlan, 'premium' | 'end'>): string | null {
  if (!plan.end) return null;
  return `Premium ${plan.premium ? 'até' : 'encerrado em'} ${formatNumericDay(plan.end)}`;
}

export interface PremiumOffer {
  months: number;
  priceCents: number;
}

export interface ClubPurchase {
  id: string;
  product: string;
  theme_id: string | null;
  months: number | null;
  amount_cents: number;
  status: string;
  created_at: string;
}

export const THEME_PRICE = { priceCents: 300, currency: 'BRL' } as const;

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatCents(cents: number): string {
  return currency.format(cents / 100);
}

export function purchaseTitle(order: Pick<ClubPurchase, 'product' | 'theme_id' | 'months'>, themeName?: string | null): string {
  return order.product === 'theme' ? `Tema ${themeName || order.theme_id}` : `Premium · ${order.months} meses`;
}

export function canResumePurchase(order: Pick<ClubPurchase, 'status' | 'product' | 'months'>): boolean {
  return order.status === 'pending' && order.product !== 'theme' && Boolean(order.months);
}

export type AppDistribution = 'apk' | 'play';

export function appDistribution(value: string | null | undefined): AppDistribution {
  return value?.trim().toLowerCase() === 'play' ? 'play' : 'apk';
}

export function appSellsPremium(os: string, distribution: string | null | undefined): boolean {
  return os === 'android' && appDistribution(distribution) === 'apk';
}

export function premiumOfferLabel(offer: PremiumOffer): string {
  return `${offer.months} meses · ${formatCents(offer.priceCents)}`;
}

export interface ClubReport {
  id: string;
  reason: string;
  resolved_at: string | null;
  created_at?: string;
}

export interface ClubAuditEvent {
  id: string;
  action: string;
  created_at: string;
}

export interface ClubModerationData {
  reports: ClubReport[];
  events: ClubAuditEvent[];
  members: Array<{ id: string; name: string | null }>;
}

export const CLUB_REPORT_MIN = 5;
export const CLUB_REPORT_MAX = 2000;

export function clubReportReady(reason: string): boolean {
  return reason.trim().length >= CLUB_REPORT_MIN;
}

export function reportTargetOptions(members: ClubModerationData['members'], myId: string | null): Array<{ value: string; label: string }> {
  return [
    { value: '', label: 'Sem membro específico' },
    ...members.filter(member => member.id !== myId).map(member => ({ value: member.id, label: member.name || 'Membro' })),
  ];
}

export function withReportResolved(data: ClubModerationData, reportId: string, resolvedAt: string | null): ClubModerationData {
  return { ...data, reports: data.reports.map(report => (report.id === reportId ? { ...report, resolved_at: resolvedAt } : report)) };
}

export const CLUB_PICTURE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
