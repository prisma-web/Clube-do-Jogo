import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Linking, Platform, Share, View } from 'react-native';
import { useClientSession, useMeeting } from '@clube-do-jogo/client';
import { approveMeeting, completeMeeting, removeMeetingOption, type ClubMembership, type LabelledMeeting } from '@clube-do-jogo/data';
import {
  attendanceRows,
  canRemoveMeetingOption,
  isLeadingOption,
  leadingMeetingOption,
  MEETING_DATE_UNKNOWN_LABEL,
  MEETING_MODE_LABELS,
  meetingActions,
  meetingOptionVotesLabel,
  rsvpAnsweredMessage,
  rsvpReasonSuggested,
  showsAttendance,
  sortMeetingOptions,
  type ClubMeetingDetail,
  type MeetingAction,
  type MeetingMember,
  type MeetingOption,
  type RsvpStatus,
} from '@clube-do-jogo/domain';
import { formatDayHeading, formatEventDate, formatEventDateLong, formatEventDistance } from '@clube-do-jogo/domain/when';
import { go } from '@/lib/nav';
import { haptic, Icon, Press, Text, type IconName } from '@/ui/base';
import { Bubble } from '@/ui/badges';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { Notice } from '@/ui/form';
import { Card, ListSection } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { confirm, dismissToast, toast } from '@/ui/overlayStore';
import { AfterEntry } from '@/ui/page-entry';
import { PersonAvatarStack } from '@/ui/people';
import { Screen } from '@/ui/screen';
import { MeetingTabs } from '../club/MeetingTabs';
import { useClubCycle } from '../club/use-club-cycle';
import { CancelMeetingSheet, DecideSheet, MeetingEditSheet, RsvpReasonSheet, SuggestOptionSheet } from './meeting-sheets';
import { ChangedPill, MeetingStatusPill, Pill, RsvpButtons, RsvpPill, siteOrigin, writer } from './pieces';
import { bounded, CLUB_MEMBERS_MAX } from '@/ui/bounded';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function MeetingSkeleton() {
  return (
    <View className="gap-6">
      <View className="gap-3">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-6 w-40 rounded-full" />
      </View>
      <Skeleton className="h-32 w-full rounded-card" />
      <Skeleton className="h-40 w-full rounded-card" />
    </View>
  );
}

export function MeetingPage({ club, meetingId }: { club: ClubMembership; meetingId: string }) {
  const list = `/c/${club.slug}/encontros`;
  const valid = UUID.test(meetingId);
  const query = useMeeting(meetingId, valid);
  const detail = valid ? query.data : null;
  if (detail) return <MeetingContent club={club} detail={detail} query={query} />;
  return (
    <Screen back={list} onRefresh={valid ? () => query.refetch() : undefined}>
      {detail === null ? (
        <EmptyState icon="calendar-days" title="Encontro não encontrado" message="Ele pode ter sido removido, ou é de outro clube." action={<Button title="Ver encontros" onPress={() => go(list, { replace: true })} />} />
      ) : query.error ? (
        <EmptyState icon="cloud-off" title="Não foi possível carregar o encontro" message={query.error.message} action={<Button variant="tinted" title="Tentar de novo" onPress={() => void query.refetch()} />} />
      ) : (
        <MeetingSkeleton />
      )}
    </Screen>
  );
}

function InfoRow({ icon, label, title, detail, note, link }: { icon: IconName; label: string; title: string; detail?: string; note?: string; link?: { href: string; label: string } }) {
  return (
    <View className="min-h-[3.75rem] flex-row items-center gap-3 px-4 py-2.5">
      <Icon name={icon} size={20} color="label-2" />
      <View className="min-w-0 flex-1">
        <Text className="text-footnote font-medium text-label-2">{label}</Text>
        <Text className="text-body text-label">
          {title}
          {detail ? <Text className="text-label-2"> · {detail}</Text> : null}
        </Text>
        {note ? <Text className="mt-0.5 text-footnote text-label-2">{note}</Text> : null}
      </View>
      {link ? (
        <Press feedback="scale" label={link.label} onPress={() => void Linking.openURL(link.href)} className="min-h-11 flex-row items-center gap-1 px-2">
          <Text className="text-subhead font-medium text-accent-text">{link.label}</Text>
          <Icon name="external-link" size={16} color="accent-text" />
        </Press>
      ) : null}
    </View>
  );
}

function OptionRow({ option, leading, voters, removable, canVote, onVote, onRemove }: { option: MeetingOption; leading: boolean; voters: MeetingMember[]; removable: boolean; canVote: boolean; onVote: () => void; onRemove: () => void }) {
  return (
    <View className="min-h-16 flex-row items-center gap-2 py-2 pl-4 pr-2">
      <View className="min-w-0 flex-1">
        <Text className="text-body text-label">{option.kind === 'time' ? formatEventDate(option.starts_at!) : option.location_name}</Text>
        <View className="mt-1 min-h-7 flex-row flex-wrap items-center gap-x-2 gap-y-1">
          {voters.length > 0 ? <PersonAvatarStack people={voters} max={5} size={28} /> : null}
          <Text className="tabular text-subhead text-label-2">{meetingOptionVotesLabel(option.votes)}</Text>
          {leading ? <Text className="text-subhead font-medium text-accent-text">· Mais votada</Text> : null}
          {option.location_url ? (
            <Press feedback="scale" label="Abrir link" onPress={() => void Linking.openURL(option.location_url!)} className="flex-row items-center gap-1">
              <Text className="text-subhead font-medium text-accent-text">Abrir link</Text>
              <Icon name="external-link" size={14} color="accent-text" />
            </Press>
          ) : null}
        </View>
      </View>
      <Press
        feedback="scale"
        disabled={!canVote}
        label="Posso"
        accessibilityState={{ selected: option.mine, disabled: !canVote }}
        onPress={() => {
          haptic.tick();
          onVote();
        }}
        className={`h-11 flex-row items-center gap-1.5 rounded-button px-4 ${option.mine ? 'border-[1.5px] border-accent bg-accent-soft' : 'bg-fill-3'} ${canVote ? '' : 'opacity-70'}`}
      >
        <View style={{ opacity: option.mine ? 1 : 0 }}>
          <Icon name="check" size={16} color="accent-text" strokeWidth={2.6} />
        </View>
        <Text className={`text-subhead ${option.mine ? 'font-semibold text-accent-text' : 'text-label'}`}>Posso</Text>
      </Press>
      {removable ? <IconButton icon="trash-2" label="Remover sugestão" variant="plain" size="sm" onPress={onRemove} /> : <View className="w-2" />}
    </View>
  );
}

function OptionList({ title, empty, options, leaderId, members, myId, manager, canVote, onVote, onRemove, onSuggest, suggestLabel }: { title: string; empty: string; options: MeetingOption[]; leaderId?: string; members: Map<string, MeetingMember>; myId: string; manager: boolean; canVote: boolean; onVote: (option: MeetingOption) => void; onRemove: (option: MeetingOption) => void; onSuggest?: () => void; suggestLabel: string }) {
  return (
    <ListSection title={title} aside={onSuggest ? <Button variant="plain" size="sm" icon="plus" title={suggestLabel} onPress={onSuggest} /> : undefined}>
      {options.length === 0 ? <Text className="px-4 py-4 text-subhead text-label-2">{empty}</Text> : null}
      {options.map((option) => (
        <OptionRow
          key={option.id}
          option={option}
          leading={isLeadingOption(option, leaderId, options.length)}
          voters={option.voter_ids.map((id) => members.get(id)).filter((member): member is MeetingMember => !!member)}
          removable={canRemoveMeetingOption(option, { userId: myId, role: manager ? 'admin' : 'member' })}
          canVote={canVote}
          onVote={() => onVote(option)}
          onRemove={() => onRemove(option)}
        />
      ))}
    </ListSection>
  );
}

function Attendance({ detail, myId }: { detail: ClubMeetingDetail; myId: string }) {
  const rows = attendanceRows(detail);
  if (!rows.length) return null;
  return (
    <ListSection title="Presença">
      {bounded(rows, CLUB_MEMBERS_MAX).map(({ member, rsvp }) => (
        <View key={member.id} className="min-h-[3.25rem] flex-row items-center gap-3 px-4 py-2">
          <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} size={36} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-body text-label">
              {member.name}
              {member.id === myId ? <Text className="text-label-2"> (você)</Text> : null}
            </Text>
            {rsvp?.reason ? (
              <Bubble className="mt-1 self-start">
                <Text className="text-subhead text-label">{rsvp.reason}</Text>
              </Bubble>
            ) : null}
          </View>
          {rsvp ? <RsvpPill status={rsvp.status} /> : <Text className="text-subhead text-label-2">Sem resposta</Text>}
        </View>
      ))}
    </ListSection>
  );
}

function MeetingContent({ club, detail, query }: { club: ClubMembership; detail: ClubMeetingDetail; query: ReturnType<typeof useMeeting> }) {
  const session = useClientSession();
  const { meeting } = detail;
  const { myId, edit, refresh, fail } = query;
  const { activeCycle } = useClubCycle();
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [decideOpen, setDecideOpen] = useState(false);
  const [suggest, setSuggest] = useState<'time' | 'place' | null>(null);
  const [reasonFor, setReasonFor] = useState<RsvpStatus | null>(null);
  const [approving, setApproving] = useState(false);
  const undoTo = useRef<{ previous: ClubMeetingDetail['my_rsvp']; status: RsvpStatus } | null>(null);
  const actions = useMemo(() => meetingActions(meeting, { userId: myId, role: detail.my_role }), [detail.my_role, meeting, myId]);
  const can = (action: MeetingAction) => actions.includes(action);
  const manager = detail.my_role === 'owner' || detail.my_role === 'admin';
  const membersById = useMemo(() => new Map(detail.members.map((member) => [member.id, member])), [detail.members]);
  const proposer = meeting.created_by ? membersById.get(meeting.created_by) : undefined;
  const options = useMemo(() => sortMeetingOptions(detail.options), [detail.options]);
  const polling = meeting.status === 'planning' || meeting.status === 'proposed';

  const applySaved = (saved: LabelledMeeting) => {
    edit((current) => ({ ...current, meeting: { ...current.meeting, ...saved } }));
    void refresh();
  };
  const announce = (status: RsvpStatus | null, previous: ClubMeetingDetail['my_rsvp']) =>
    toast({
      message: rsvpAnsweredMessage(status),
      undo: () => void query.saveRsvp(previous?.status ?? null, previous?.reason ?? null),
    });
  const choose = async (status: RsvpStatus) => {
    const previous = detail.my_rsvp;
    dismissToast();
    if (previous?.status === status) return setReasonFor(status);
    if (!(await query.saveRsvp(status, null))) return;
    if (rsvpReasonSuggested(status)) {
      undoTo.current = { previous, status };
      setReasonFor(status);
    } else announce(status, previous);
  };
  const closeReason = () => {
    setReasonFor(null);
    const pending = undoTo.current;
    undoTo.current = null;
    if (pending) announce(pending.status, pending.previous);
  };
  const approve = async () => {
    setApproving(true);
    try {
      applySaved(await approveMeeting(writer(session), meeting.id));
      haptic.done();
      toast({ message: 'Proposta aprovada: o clube já pode sugerir datas' });
    } catch (error) {
      fail(error, 'Não foi possível aprovar a proposta.');
    } finally {
      setApproving(false);
    }
  };
  const share = async () => {
    const url = `${siteOrigin()}/c/${club.slug}/encontros/${meeting.id}`;
    try {
      await Share.share(Platform.OS === 'ios' ? { title: meeting.label, url } : { title: meeting.label, message: url }, { dialogTitle: meeting.label });
    } catch {
      toast({ message: 'Não foi possível compartilhar agora.', tone: 'error' });
    }
  };
  const complete = async () => {
    const yes = await confirm({ title: 'Marcar como realizado?', message: 'O encontro vai para o histórico do clube, com a lista de presença.', confirm: 'Marcar' });
    if (!yes) return;
    try {
      applySaved(await completeMeeting(writer(session), meeting.id));
      haptic.done();
      toast({ message: 'Encontro realizado' });
    } catch (error) {
      fail(error, 'Não foi possível concluir o encontro.');
    }
  };
  const remove = async (target: MeetingOption) => {
    const yes = await confirm({ title: 'Remover esta sugestão?', message: 'Os “posso” marcados nela também somem.', confirm: 'Remover', destructive: true });
    if (!yes) return;
    edit((current) => ({ ...current, options: current.options.filter((option) => option.id !== target.id) }));
    try {
      await removeMeetingOption(writer(session), target.id);
    } catch (error) {
      fail(error, 'Não foi possível remover a sugestão.');
    }
    void refresh();
  };

  const menu = [
    can('edit') && { title: 'Editar encontro', icon: 'pencil' as const, onPress: () => setEditOpen(true) },
    can('complete') && { title: 'Marcar como realizado', icon: 'check-circle-2' as const, onPress: () => void complete() },
    can('cancel') && { title: manager ? 'Cancelar encontro' : 'Retirar proposta', icon: 'x-circle' as const, destructive: true, onPress: () => setCancelOpen(true) },
  ];
  const hasMenu = menu.some(Boolean);
  const optionList = (kind: 'time' | 'place', title: string, empty: string, suggestLabel: string): ReactNode => (
    <OptionList
      title={title}
      empty={empty}
      options={options.filter((option) => option.kind === kind)}
      leaderId={leadingMeetingOption(detail.options, kind)?.id}
      members={membersById}
      myId={myId}
      manager={manager}
      canVote={can('vote')}
      onVote={(option) => void query.vote(option)}
      onRemove={(option) => void remove(option)}
      onSuggest={can('suggest') ? () => setSuggest(kind) : undefined}
      suggestLabel={suggestLabel}
    />
  );

  return (
    <Screen
      back={`/c/${club.slug}/encontros`}
      onRefresh={() => query.refetch()}
      trailing={
        <View className="flex-row items-center gap-2">
          <IconButton icon="share-2" label="Compartilhar" onPress={() => void share()} />
          {hasMenu ? <IconButton icon="ellipsis" label="Ações do encontro" menuOnTap menu={menu} /> : null}
        </View>
      }
    >
      <View>
        <Text display className="text-title1 text-label">
          {meeting.label}
        </Text>
        <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
          <MeetingStatusPill status={meeting.status} />
          <ChangedPill meeting={meeting} />
          <Pill label={MEETING_MODE_LABELS[meeting.mode]} />
        </View>
        <View className="mt-4">
          <MeetingTabs value="detalhes" />
        </View>
      </View>

      {meeting.status === 'proposed' ? (
        <Notice tone="info" title={proposer ? `Proposta de ${proposer.id === myId ? 'você' : proposer.name}` : 'Proposta de um membro'} action={can('approve') ? <Button size="sm" loading={approving} title="Aprovar" onPress={() => void approve()} /> : undefined}>
          {can('approve') ? 'Aprove para o clube sugerir e votar, ou já decida a data.' : 'Aguardando um administrador aprovar. Enquanto isso, dá para sugerir datas e lugares.'}
        </Notice>
      ) : null}
      {meeting.status === 'planning' ? (
        <Notice tone="info" title="Em planejamento">
          {can('decide') ? 'Sugira datas e lugares e veja quem pode. Quando quiser, decida a data e o lugar.' : 'Sugira datas e lugares e marque as que você pode. Um administrador decide a data.'}
        </Notice>
      ) : null}
      {meeting.status === 'cancelled' ? (
        <Notice tone="error" title="Encontro cancelado">
          {meeting.cancel_reason || 'Nenhum motivo foi informado.'}
        </Notice>
      ) : null}

      <ListSection>
        <InfoRow
          icon="calendar-days"
          label="Quando"
          title={meeting.starts_at ? formatEventDateLong(meeting.starts_at) : MEETING_DATE_UNKNOWN_LABEL}
          detail={meeting.starts_at ? (meeting.status === 'scheduled' ? formatEventDistance(meeting.starts_at) : undefined) : polling ? 'Vote nas sugestões abaixo.' : undefined}
          note={meeting.status === 'scheduled' && meeting.changed_at ? `Alterado ${formatDayHeading(meeting.changed_at).toLowerCase()}. Confira a data e o lugar.` : undefined}
        />
        <InfoRow
          icon={meeting.mode === 'online' ? 'video' : 'map-pin'}
          label="Onde"
          title={meeting.location_name || (meeting.mode === 'online' ? 'Online' : 'Lugar a definir')}
          link={meeting.location_url ? { href: meeting.location_url, label: meeting.mode === 'online' ? 'Abrir link' : 'Abrir mapa' } : undefined}
        />
        {meeting.notes ? (
          <View className="px-4 py-3">
            <Text className="text-footnote font-medium text-label-2">Observações</Text>
            <Text selectable className="mt-1 text-body text-label">
              {meeting.notes}
            </Text>
          </View>
        ) : null}
      </ListSection>

      {can('rsvp') ? (
        <View accessibilityLabel="Sua presença">
        <Card className="gap-3 p-4">
          <View className="flex-row items-baseline justify-between gap-3">
            <Text accessibilityRole="header" className="text-headline text-label">
              Você vai?
            </Text>
            {detail.counts.pending > 0 ? <Text className="tabular text-subhead text-label-2">{detail.counts.pending} sem resposta</Text> : null}
          </View>
          <RsvpButtons value={detail.my_rsvp?.status ?? null} counts={detail.counts} onChange={(status) => void choose(status)} />
          <View className="min-h-11 flex-row items-center gap-2">
            <View className="min-w-0 flex-1">
              {!detail.my_rsvp ? (
                <Text className="text-subhead text-label-2">Responda para o clube se organizar.</Text>
              ) : detail.my_rsvp.reason ? (
                <Bubble className="self-start">
                  <Text className="text-subhead text-label">{detail.my_rsvp.reason}</Text>
                </Bubble>
              ) : (
                <Text className="text-subhead text-label-2">Sem justificativa.</Text>
              )}
            </View>
            {detail.my_rsvp ? (
              <>
                <Button
                  variant="plain"
                  size="sm"
                  title="Limpar"
                  onPress={async () => {
                    const previous = detail.my_rsvp;
                    dismissToast();
                    if (await query.saveRsvp(null, null)) announce(null, previous);
                  }}
                />
                <Button variant="plain" size="sm" title={detail.my_rsvp.reason ? 'Editar' : 'Justificar'} onPress={() => setReasonFor(detail.my_rsvp!.status)} />
              </>
            ) : null}
          </View>
        </Card>
        </View>
      ) : null}

      {polling ? (
        <AfterEntry className="gap-6">
          {optionList('time', 'Datas e horários', 'Nenhuma data sugerida ainda.', 'Sugerir data')}
          {optionList('place', meeting.mode === 'online' ? 'Onde' : 'Lugares', 'Nenhum lugar sugerido ainda.', 'Sugerir lugar')}
          {can('decide') ? (
            <View className="gap-1.5">
              <Button block title="Decidir data e lugar" onPress={() => setDecideOpen(true)} />
              <Text className="px-4 text-center text-footnote text-label-2">O encontro fica marcado e todo o clube é avisado.</Text>
            </View>
          ) : null}
        </AfterEntry>
      ) : null}

      {showsAttendance(detail) ? (
        <AfterEntry>
          <Attendance detail={detail} myId={myId} />
        </AfterEntry>
      ) : null}

      <MeetingEditSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        meeting={meeting}
        cycle={activeCycle}
        reschedule={can('reschedule')}
        onSaved={(saved) => {
          applySaved(saved);
          toast({ message: 'Encontro atualizado' });
        }}
      />
      <CancelMeetingSheet
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        meeting={meeting}
        withdraw={!manager}
        onCancelled={(saved) => {
          applySaved(saved);
          toast({ message: manager ? 'Encontro cancelado' : 'Proposta retirada' });
        }}
      />
      {polling ? (
        <>
          <DecideSheet
            open={decideOpen}
            onClose={() => setDecideOpen(false)}
            detail={detail}
            onDecided={(saved) => {
              applySaved(saved);
              toast({ message: 'Encontro marcado: o clube foi avisado' });
            }}
          />
          <SuggestOptionSheet kind={suggest} onClose={() => setSuggest(null)} meeting={meeting} onAdded={() => void refresh()} />
        </>
      ) : null}
      <RsvpReasonSheet status={reasonFor} initial={detail.my_rsvp?.reason || ''} onClose={closeReason} onSave={(status, reason) => query.saveRsvp(status, reason.trim() || null)} />
    </Screen>
  );
}
