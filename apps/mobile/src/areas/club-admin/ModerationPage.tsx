import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession, useClubModeration } from '@clube-do-jogo/client';
import { blockUser, CLUB_AUDIT_EVENTS_LIMIT, CLUB_REPORTS_LIMIT, errorText, fileClubReport, setClubReportResolved, type ClubMembership } from '@clube-do-jogo/data';
import {
  canManageClub,
  CLUB_REPORT_MAX,
  clubAuditActionLabel,
  clubReportReady,
  clubReportStatusLabels,
  reportTargetOptions,
  withReportResolved,
  type ClubModerationData,
  type ClubReport,
} from '@clube-do-jogo/domain';
import { formatShortDateTime } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { haptic, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { DelayedSkeleton, Skeleton } from '@/ui/feedback';
import { TextArea } from '@/ui/fields';
import { Card, SectionHeader } from '@/ui/list';
import { toast } from '@/ui/overlayStore';
import { Select } from '@/ui/select';
import { AfterEntry } from '@/ui/page-entry';
import { Screen } from '@/ui/screen';
import { bounded } from '@/ui/bounded';
import { writer } from './pieces';

function showError(error: unknown, fallback: string) {
  toast({ message: errorText(error, fallback), tone: 'error' });
}

function ReportSkeleton() {
  return (
    <Card className="mt-2 px-4 py-3">
      <View className="h-[1.375rem] justify-center">
        <Skeleton className="h-4 w-4/5" />
      </View>
      <View className="mt-2 h-8 flex-row items-center justify-between">
        <Skeleton className="h-6 w-20 rounded-button" />
        <Skeleton className="h-8 w-32 rounded-button" />
      </View>
    </Card>
  );
}

export function ModerationPage({ club }: { club: ClubMembership }) {
  const { userId } = useApp();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const admin = canManageClub(club.role);
  const query = useClubModeration(club.id, admin);
  const key = keys.clubModeration(session, club.id, admin);
  const [reason, setReason] = useState('');
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const data = query.data;

  async function submit() {
    if (!userId || !clubReportReady(reason)) return;
    setBusy(true);
    try {
      await fileClubReport(writer(session), { clubId: club.id, reporterId: userId, targetUserId: target || null, reason });
    } catch (error) {
      setBusy(false);
      showError(error, 'Não foi possível enviar a denúncia.');
      return;
    }
    setBusy(false);
    setReason('');
    haptic.done();
    toast({ message: 'Denúncia enviada aos administradores' });
    void query.refetch();
  }

  async function block() {
    if (!userId) return;
    setBusy(true);
    try {
      await blockUser(writer(session), userId, target);
      toast({ message: 'Membro bloqueado para você' });
    } catch (error) {
      showError(error, 'Não foi possível bloquear.');
    } finally {
      setBusy(false);
    }
  }

  async function setResolved(report: ClubReport, resolved: boolean, announce = true) {
    const resolvedAt = resolved ? new Date().toISOString() : null;
    const apply = (value: string | null) => queryClient.setQueryData<ClubModerationData>(key, (current) => (current ? withReportResolved(current, report.id, value) : current));
    apply(resolvedAt);
    try {
      await setClubReportResolved(writer(session), report.id, resolvedAt);
    } catch (error) {
      apply(report.resolved_at);
      showError(error, 'Não foi possível atualizar a denúncia.');
      return;
    }
    if (announce)
      toast({
        message: resolved ? 'Denúncia marcada como resolvida' : 'Denúncia reaberta',
        undo: () => void setResolved({ ...report, resolved_at: resolvedAt }, !resolved, false),
      });
  }

  return (
    <Screen title="Moderação" subtitle={club.name} back={`/c/${club.slug}/configuracoes`} keyboard onRefresh={() => query.refetch()}>
      <Card className="gap-4 p-4">
        <View>
          <Text accessibilityRole="header" className="text-headline text-label">
            Nova denúncia
          </Text>
          <Text className="mt-0.5 text-subhead text-label-2">Só os administradores do clube leem o que você enviar.</Text>
        </View>
        <Select label="Membro relacionado (opcional)" value={target} onValueChange={setTarget} options={reportTargetOptions(data?.members || [], userId)} />
        <TextArea label="O que aconteceu?" maxLength={CLUB_REPORT_MAX} value={reason} onChangeText={setReason} />
        <View className="flex-row flex-wrap gap-2">
          {target ? <Button variant="gray" disabled={busy} title="Bloquear para mim" onPress={() => void block()} /> : null}
          <Button loading={busy} disabled={!clubReportReady(reason)} title="Enviar denúncia" onPress={() => void submit()} />
        </View>
      </Card>
      <View className="min-h-40">
        <SectionHeader title={admin ? 'Denúncias do clube' : 'Minhas denúncias'} />
        <DelayedSkeleton loading={query.isLoading} fallback={<ReportSkeleton />}>
          {data?.reports.length ? (
            <Card className="mt-2 overflow-hidden">
              {bounded(data.reports, CLUB_REPORTS_LIMIT).map((report, index) => (
                <View key={report.id} className={`px-4 py-3 ${index ? 'border-t-hairline border-separator' : ''}`}>
                  <Text selectable className="text-body text-label">
                    {report.reason}
                  </Text>
                  <View className="mt-2 min-h-8 flex-row flex-wrap items-center justify-between gap-2">
                    <View className={`rounded-button px-2.5 py-0.5 ${report.resolved_at ? 'bg-sys-green/15' : 'bg-sys-orange/15'}`}>
                      <Text className={`text-footnote font-medium ${report.resolved_at ? 'text-sys-green' : 'text-sys-orange'}`}>{report.resolved_at ? clubReportStatusLabels.resolved : clubReportStatusLabels.open}</Text>
                    </View>
                    {admin && !report.resolved_at ? <Button variant="tinted" size="sm" title="Marcar resolvida" onPress={() => void setResolved(report, true)} /> : null}
                  </View>
                </View>
              ))}
            </Card>
          ) : (
            <Text className="mt-2 text-subhead text-label-2">{query.error ? 'Não foi possível carregar as denúncias.' : 'Nenhuma denúncia registrada.'}</Text>
          )}
        </DelayedSkeleton>
      </View>
      {admin && data?.events.length ? (
        <AfterEntry>
        <View>
          <SectionHeader title="Histórico administrativo" />
          <Card className="mt-2 overflow-hidden">
            {bounded(data.events, CLUB_AUDIT_EVENTS_LIMIT).map((event, index) => (
              <View key={event.id} className={`min-h-11 flex-row items-center justify-between gap-3 px-4 py-2 ${index ? 'border-t-hairline border-separator' : ''}`}>
                <Text className="min-w-0 shrink text-subhead text-label">{clubAuditActionLabel(event.action)}</Text>
                <Text className="tabular text-footnote text-label-2">{formatShortDateTime(event.created_at)}</Text>
              </View>
            ))}
          </Card>
        </View>
        </AfterEntry>
      ) : null}
    </Screen>
  );
}
