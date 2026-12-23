import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession } from '@clube-do-jogo/client';
import { errorText, isClubManager, type ClubMembership } from '@clube-do-jogo/data';
import { CLUB_TABS, clubTabLabels, isClubTab, QUICK_VOTING_PARAM, QUICK_VOTING_START, type ClubTab } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ClubScope } from '@/boot/club-scope';
import { isSwitchingClub } from '@/state/club-session';
import { go, goBack } from '@/lib/nav';
import type { IconName } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { toast } from '@/ui/overlayStore';
import { TabScreen } from '@/ui/screen';
import { VotingTab } from '../voting/VotingTab';
import { ClubSwitcherSheet, ClubTitle } from './ClubSwitcher';
import { ConversationCard } from './ConversationCard';
import { MembersTab } from './MembersTab';
import { NowTab } from './NowTab';
import { ShelfTab } from './ShelfTab';

const FALLBACK: ClubTab = 'agora';
const TAB_ICONS: Record<ClubTab, IconName> = { agora: 'gamepad-2', votacao: 'trophy', membros: 'users-round', estante: 'library-big' };

type Params = { aba?: string; mes?: string; [QUICK_VOTING_PARAM]?: string };

function ClubSkeleton() {
  return (
    <View accessibilityLabel="Abrindo clube" className="gap-6">
      <Skeleton className="h-64 w-full rounded-card" />
      <Skeleton className="h-11 w-full rounded-button" />
      <Skeleton className="h-40 w-full rounded-card" />
    </View>
  );
}

export function ClubPage({ slug, back }: { slug?: string; back?: boolean }) {
  if (!slug) return <ClubPageBody back={back} />;
  return (
    <ClubScope slug={slug}>
      <ClubPageBody slug={slug} back={back} />
    </ClubScope>
  );
}

function ClubPageBody({ slug, back }: { slug?: string; back?: boolean }) {
  const app = useApp();
  const { club, ready, error } = app;
  const { top } = useSafeAreaInsets();
  const missing = !club || (!!slug && club.slug !== slug);
  const switching = isSwitchingClub(app, slug);
  if (!ready || switching || (error && missing)) {
    return (
      <TabScreen
        label="Seções do clube"
        value={FALLBACK}
        onChange={() => undefined}
        heading={<Skeleton className="h-7 w-1/2" />}
        tabs={CLUB_TABS.map((value) => ({ value, label: clubTabLabels[value], compactIcon: TAB_ICONS[value], content: null }))}
        loading={error && !switching ? <EmptyState icon="cloud-off" title={error} action={app.userId ? <Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void app.refresh().catch((reason: unknown) => toast({ message: errorText(reason, error), tone: 'error' }))} /> : undefined} /> : <ClubSkeleton />}
      />
    );
  }
  if (missing) {
    return (
      <View className="flex-1 justify-center" style={{ paddingTop: top }}>
        <EmptyState
          icon="users-round"
          title="Clube indisponível"
          message="Você não participa deste clube ou ele foi arquivado. Confira seu convite ou escolha um dos seus clubes."
          action={<Button title="Ver meus clubes" onPress={() => go('/clubes')} />}
        />
      </View>
    );
  }
  return <ClubTabs key={club.id} club={club} back={back} />;
}

function ClubTabs({ club, back }: { club: ClubMembership; back?: boolean }) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { userId, clubRole, refresh } = useApp();
  const params = useLocalSearchParams<Params>();
  const [switcher, setSwitcher] = useState(false);
  const slug = club.slug;
  const tab: ClubTab = isClubTab(params.aba) ? params.aba : FALLBACK;
  const quickRequested = params[QUICK_VOTING_PARAM] === QUICK_VOTING_START;

  const reload = () => Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: keys.club(session) }), queryClient.invalidateQueries({ queryKey: keys.meetingLists(session) })]);
  const month = params.mes ?? null;
  const voting = tab === 'votacao';

  const now = useMemo(() => <NowTab slug={slug} onOpenMembers={() => router.setParams({ aba: 'membros', [QUICK_VOTING_PARAM]: undefined })} conversation={<ConversationCard slug={slug} />} />, [slug]);
  const votes = useMemo(() => <VotingTab active={voting} slug={slug} quickRequested={quickRequested} onQuickHandled={() => router.setParams({ [QUICK_VOTING_PARAM]: undefined })} />, [voting, slug, quickRequested]);
  const members = useMemo(() => <MembersTab slug={slug} />, [slug]);
  const shelf = useMemo(() => <ShelfTab slug={slug} month={month} />, [slug, month]);
  const content: Record<ClubTab, ReactNode> = { agora: now, votacao: votes, membros: members, estante: shelf };
  const choose = (next: ClubTab) => router.setParams({ aba: next === FALLBACK ? undefined : next, [QUICK_VOTING_PARAM]: undefined });

  return (
    <View className="flex-1">
      <TabScreen
        label="Seções do clube"
        memory={`club:${userId}:${club.id}`}
        value={tab}
        onChange={choose}
        heading={
          <View className="min-w-0 flex-row items-center gap-1">
            {back ? (
              <View className="-ml-3">
                <IconButton icon="chevron-left" label="Voltar" variant="plain" onPress={() => goBack('/clube')} />
              </View>
            ) : null}
            <View className="min-w-0 flex-1 flex-row">
              <ClubTitle name={club.name} onPress={() => setSwitcher(true)} />
            </View>
          </View>
        }
        trailing={isClubManager(clubRole) ? <IconButton icon="settings-2" label="Ajustes do clube" variant="plain" onPress={() => go(`/c/${slug}/configuracoes`)} /> : null}
        tabs={CLUB_TABS.map((value) => ({ value, label: clubTabLabels[value], compactIcon: TAB_ICONS[value], list: value !== 'agora', onRefresh: reload, content: content[value] }))}
      />
      <ClubSwitcherSheet open={switcher} onClose={() => setSwitcher(false)} tab={tab} />
    </View>
  );
}
