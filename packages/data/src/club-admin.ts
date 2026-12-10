import {
  clubSettingsFromRow,
  clubSettingsUpdate,
  normalizeAvatarCrop,
  type AvatarCrop,
  type ClubAuditEvent,
  type ClubCardSummary,
  type ClubModerationData,
  type ClubPlan,
  type ClubPurchase,
  type ClubReport,
  type ClubSettingsForm,
  type ClubSettingsRow,
} from '@clube-do-jogo/domain';
import { readApiJson, type ApiTransport } from './api';
import { apiRoutes, type BillingCheckoutRequest, type BillingCheckoutResponse, type BillingProductsResponse } from './api-contracts';
import { callRpc, ClubRpcError } from './club-rpc';
import { rpcArgsWithNulls, type DataSupabaseClient } from './supabase';

export interface CreatedClub {
  id: string;
  slug: string;
}

export function createClub(supabase: DataSupabaseClient, name: string, slug: string): Promise<CreatedClub> {
  return callRpc<CreatedClub>(supabase, 'create_club', { club_name: name, club_slug: slug }, 'Não foi possível criar o clube. Tente novamente.');
}

export function archiveClub(supabase: DataSupabaseClient, clubId: string): Promise<null> {
  return callRpc<null>(supabase, 'archive_club', { target_club: clubId }, 'Não foi possível arquivar o clube. Tente novamente.');
}

export async function readClubCards(supabase: DataSupabaseClient): Promise<ClubCardSummary[]> {
  const { data, error } = await supabase.rpc('my_club_cards');
  if (error) throw error;
  return (data || []) as unknown as ClubCardSummary[];
}

export async function readClubSettings(supabase: DataSupabaseClient, clubId: string): Promise<ClubSettingsForm> {
  const { data, error } = await supabase.from('club_settings').select('*').eq('club_id', clubId).single();
  if (error) throw new ClubRpcError('Não foi possível carregar as configurações do clube.');
  return clubSettingsFromRow(data as ClubSettingsRow);
}

export async function saveClubSettings(supabase: DataSupabaseClient, clubId: string, form: ClubSettingsForm, saved: ClubSettingsForm | null): Promise<void> {
  const { error } = await supabase.from('club_settings').update(clubSettingsUpdate(form, saved)).eq('club_id', clubId);
  if (error) throw new ClubRpcError('Não foi possível salvar as configurações.');
}

export async function readMemberInvitesSetting(supabase: DataSupabaseClient, clubId: string): Promise<{ member_invites: boolean } | null> {
  const { data, error } = await supabase.from('club_settings').select('member_invites').eq('club_id', clubId).maybeSingle();
  if (error) throw error;
  return data as { member_invites: boolean } | null;
}

export interface ClubPhoto {
  url: string;
  crop: AvatarCrop | null;
}

export interface ClubAppearance {
  art: number | null;
  pictureVersion: string | null;
  picture: ClubPhoto | null;
}

export async function readClubAppearance(supabase: DataSupabaseClient, clubIds: readonly string[]): Promise<Record<string, ClubAppearance>> {
  if (!clubIds.length) return {};
  const settings = await supabase.from('club_settings').select('club_id, art, picture_updated_at').in('club_id', [...clubIds]);
  if (settings.error) throw settings.error;
  const rows = (settings.data || []) as Array<{ club_id: string; art: number | null; picture_updated_at: string | null }>;
  const withPicture = rows.filter(row => row.picture_updated_at).map(row => row.club_id);
  const pictures = withPicture.length
    ? await supabase.from('club_pictures').select('club_id, image_url, image_data_url, crop').in('club_id', withPicture)
    : { data: [], error: null };
  const photos = new Map<string, ClubPhoto>();
  for (const row of (pictures.error ? [] : pictures.data || []) as Array<{ club_id: string; image_url: string | null; image_data_url: string | null; crop: unknown }>) {
    const url = row.image_url || row.image_data_url;
    if (url) photos.set(row.club_id, { url, crop: row.crop ? normalizeAvatarCrop(row.crop as Partial<AvatarCrop>) : null });
  }
  return Object.fromEntries(rows.map(row => [row.club_id, { art: row.art ?? null, pictureVersion: row.picture_updated_at, picture: photos.get(row.club_id) ?? null }]));
}

export async function setClubArt(supabase: DataSupabaseClient, clubId: string, art: number | null): Promise<void> {
  const { error } = await supabase.from('club_settings').update({ art }).eq('club_id', clubId);
  if (error) throw new ClubRpcError('Não foi possível trocar a arte do clube.');
}

export function clubPictureError(error: { message?: string; hint?: string } | null): string {
  const text = `${error?.message || ''}`;
  if (/club_pictures_image_valid/.test(text)) return 'A imagem ficou grande demais. Escolha outra imagem.';
  if (/rate_limited/.test(text)) return error?.hint || 'Muitas alterações em pouco tempo. Aguarde um minuto.';
  if (/club_admin_required/.test(text)) return 'Só administradores trocam a imagem do clube.';
  return 'Não foi possível salvar a imagem do clube.';
}

export async function setClubPicture(supabase: DataSupabaseClient, clubId: string, picture: string | null): Promise<string | null> {
  const { data, error } = await supabase.rpc('set_club_picture', rpcArgsWithNulls<'set_club_picture'>({ target_club: clubId, picture }));
  if (error) throw new ClubRpcError(clubPictureError(error));
  return data;
}

export async function setClubPictureCrop(supabase: DataSupabaseClient, clubId: string, crop: AvatarCrop): Promise<string | null> {
  const { x, y, zoom } = crop;
  const { data, error } = await supabase.rpc('set_club_picture_crop', { target_club: clubId, picture_crop: { x, y, zoom } });
  if (error) throw new ClubRpcError(clubPictureError(error));
  return data;
}

export async function readClubPlan(supabase: DataSupabaseClient, clubId: string): Promise<ClubPlan> {
  const [cap, members, boost] = await Promise.all([
    supabase.rpc('club_capabilities', { target_club: clubId }),
    supabase.from('club_memberships').select('user_id', { count: 'exact', head: true }).eq('club_id', clubId).eq('status', 'active'),
    supabase.from('club_boosts').select('ends_at').eq('club_id', clubId).is('revoked_at', null).order('ends_at', { ascending: false }).limit(1),
  ]);
  if (cap.error) throw cap.error;
  return { ...(cap.data as object), members: members.count || 0, end: boost.data?.[0]?.ends_at || null } as ClubPlan;
}

export async function readClubPurchases(supabase: DataSupabaseClient, clubId: string, buyerId: string): Promise<ClubPurchase[]> {
  const { data, error } = await supabase
    .from('checkout_orders')
    .select('id,product,theme_id,months,amount_cents,status,created_at')
    .eq('club_id', clubId)
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data || []) as ClubPurchase[];
}

export async function readClubModeration(supabase: DataSupabaseClient, clubId: string, manager: boolean): Promise<ClubModerationData> {
  const [reports, events, memberships] = await Promise.all([
    supabase.from('club_reports').select('id,reason,resolved_at,created_at').eq('club_id', clubId).order('created_at', { ascending: false }).limit(100),
    manager
      ? supabase.from('club_audit_events').select('id,action,created_at').eq('club_id', clubId).order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as ClubAuditEvent[], error: null }),
    supabase.from('club_memberships').select('user_id').eq('club_id', clubId).eq('status', 'active'),
  ]);
  if (reports.error) throw reports.error;
  const profiles = await supabase.from('profiles').select('id,name').in('id', (memberships.data || []).map(row => row.user_id));
  return {
    reports: (reports.data || []) as ClubReport[],
    events: (events.data || []) as ClubAuditEvent[],
    members: profiles.data || [],
  };
}

export async function fileClubReport(supabase: DataSupabaseClient, input: { clubId: string; reporterId: string; targetUserId: string | null; reason: string }): Promise<void> {
  const { error } = await supabase
    .from('club_reports')
    .insert({ club_id: input.clubId, reporter_id: input.reporterId, target_user_id: input.targetUserId || null, reason: input.reason });
  if (error) throw new ClubRpcError('Não foi possível enviar a denúncia.');
}

export async function blockUser(supabase: DataSupabaseClient, userId: string, blockedUserId: string): Promise<void> {
  const { error } = await supabase.from('user_blocks').upsert({ user_id: userId, blocked_user_id: blockedUserId });
  if (error) throw new ClubRpcError('Não foi possível bloquear.');
}

export async function setClubReportResolved(supabase: DataSupabaseClient, reportId: string, resolvedAt: string | null): Promise<void> {
  const { error } = await supabase.from('club_reports').update({ resolved_at: resolvedAt }).eq('id', reportId);
  if (error) throw new ClubRpcError('Não foi possível atualizar a denúncia.');
}

export function readBillingProducts(api: ApiTransport): Promise<BillingProductsResponse> {
  return readApiJson<BillingProductsResponse>(api, apiRoutes.billingProducts.path);
}

export function startPremiumCheckout(api: ApiTransport, request: BillingCheckoutRequest): Promise<BillingCheckoutResponse> {
  return readApiJson<BillingCheckoutResponse>(api, apiRoutes.billingCheckout.path, {
    method: apiRoutes.billingCheckout.method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
}
