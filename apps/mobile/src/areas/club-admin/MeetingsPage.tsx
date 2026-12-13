import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useClubCards, useMeetings } from '@clube-do-jogo/client';
import type { ClubMembership } from '@clube-do-jogo/data';
import { canManageClub, meetingCreatedMessage, meetingPlanningCue, meetingSuggestionCount, splitMeetings, type ClubMeetingSummary } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, QueryState, Skeleton } from '@/ui/feedback';
import { Card, ListSection } from '@/ui/list';
import { toast } from '@/ui/overlayStore';
import { AfterEntry } from '@/ui/page-entry';
import { Screen } from '@/ui/screen';
import { MeetingCreateSheet } from './meeting-sheets';
import { DateTile } from '@/ui/date-tile';
import { ChangedPill, MeetingFacts, MeetingStatusPill, Pill, RsvpPill } from './pieces';
import { bounded, FEW_MAX } from '@/ui/bounded';

function MeetingsSkeleton() {
  return (
    <View className="gap-6">
      {[2, 1].map((rows, section) => (
        <View key={section}>
          <View className="mb-1.5 ml-4 h-6 justify-center">
            <Skeleton className="h-4 w-28" />
          </View>
          <Card className="overflow-hidden">
            {bounded(Array.from({ length: rows }), FEW_MAX).map((_, index) => (
              <View key={index}>
                {index > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
                <View className="h-[92px] flex-row items-center gap-3 px-4">
                  <Skeleton className="size-12" />
                  <View className="flex-1 gap-2">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-3 w-2/3" />
                  </View>
                </View>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </View>
  );
}

function planningTrailing(meeting: ClubMeetingSummary) {
  const cue = meetingPlanningCue(meeting);
  if (cue.kind === 'proposed') return <MeetingStatusPill status="proposed" />;
  if (cue.kind === 'suggest') return <Pill tone="accent" label="Sugerir" />;
  if (cue.kind === 'vote') return <Pill tone="accent" label="Votar" />;
  return <Text className="text-subhead text-label-2">{meetingSuggestionCount(cue.count)}</Text>;
}

export function MeetingsPage({ club }: { club: ClubMembership }) {
  const manager = canManageClub(club.role);
  const meetings = useMeetings(club.id);
  const cards = useClubCards();
  const gameTitle = cards.data?.find((card) => card.club_id === club.id)?.cycle?.game?.title;
  const [createOpen, setCreateOpen] = useState(false);
  const base = `/c/${club.slug}`;
  const row = (meeting: ClubMeetingSummary, trailing: ReactNode) => (
    <Press key={meeting.id} feedback="row" label={meeting.label} onPress={() => go(`${base}/encontros/${meeting.id}`)} className="min-h-16 flex-row items-center gap-3 py-2 pl-4 pr-3">
      <DateTile date={meeting.starts_at} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={2} className="text-body text-label">
          {meeting.label}
        </Text>
        <MeetingFacts meeting={meeting} />
        <View className="mt-1.5 flex-row flex-wrap items-center gap-1.5">{trailing}</View>
      </View>
      <Icon name="chevron-right" size={16} color="label-4" />
    </Press>
  );
  return (
    <Screen title="Encontros" back={base} trailing={<Button variant="tinted" size="sm" icon="plus" title={manager ? 'Novo' : 'Propor'} onPress={() => setCreateOpen(true)} />} onRefresh={() => meetings.refetch()}>
      <QueryState
        query={meetings}
        skeleton={<MeetingsSkeleton />}
        errorTitle="Não foi possível carregar os encontros"
        isEmpty={(items) => items.length === 0}
        empty={
          <EmptyState
            icon="calendar-days"
            title="Nenhum encontro ainda"
            message={manager ? undefined : 'Um administrador aprova a proposta e o clube vota nas datas.'}
            action={<Button title={manager ? 'Novo encontro' : 'Propor encontro'} onPress={() => setCreateOpen(true)} />}
          />
        }
      >
        {(items) => {
          const { upcoming, planning, past } = splitMeetings(items);
          return (
            <View className="gap-6">
              {upcoming.length > 0 ? (
                <ListSection title="Próximos">
                  {upcoming.map((meeting) =>
                    row(
                      meeting,
                      <>
                        <ChangedPill meeting={meeting} />
                        {meeting.my_rsvp ? <RsvpPill status={meeting.my_rsvp} /> : <Pill tone="accent" label="Responder" />}
                      </>,
                    ),
                  )}
                </ListSection>
              ) : null}
              {planning.length > 0 ? (
                <ListSection title="Em planejamento" footer="Sugira datas e lugares e marque as que você pode.">
                  {planning.map((meeting) => row(meeting, planningTrailing(meeting)))}
                </ListSection>
              ) : null}
              {!upcoming.length && !planning.length ? (
                <Card className="px-4 py-5">
                  <Text className="text-headline text-label">Nenhum encontro em aberto</Text>
                  <Text className="mt-1 text-subhead text-label-2">{manager ? 'Crie o próximo quando quiser.' : 'Que tal propor o próximo?'}</Text>
                </Card>
              ) : null}
              {past.length > 0 ? (
                <AfterEntry>
                  <ListSection title="Anteriores">{past.map((meeting) => row(meeting, <MeetingStatusPill status={meeting.status} />))}</ListSection>
                </AfterEntry>
              ) : null}
            </View>
          );
        }}
      </QueryState>
      <MeetingCreateSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        clubId={club.id}
        manager={manager}
        gameTitle={gameTitle}
        onCreated={(meeting) => {
          void meetings.refetch();
          toast({ message: meetingCreatedMessage(meeting.status) });
          go(`${base}/encontros/${meeting.id}`);
        }}
      />
    </Screen>
  );
}
