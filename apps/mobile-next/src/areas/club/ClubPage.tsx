import { useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession } from '@clube-do-jogo/client';
import { isClubManager } from '@clube-do-jogo/data';
import { CLUB_TABS, clubTabLabels, isClubTab, QUICK_VOTING_PARAM, QUICK_VOTING_START, type ClubTab } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go, goBack } from '@/lib/nav';
import { useBottomRoom } from '@/shell/insets';
import { useColor } from '@/theme';
import { IconButton } from '@/ui/button';
import { Chip, ChipRow } from '@/ui/controls';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { Button } from '@/ui/button';
import { VotingTab } from '../voting/VotingTab';
import { ClubMark, ClubSwitcherSheet, ClubTitle } from './ClubSwitcher';
import { ConversationCard } from './ConversationCard';
import { MembersTab } from './MembersTab';
import { NowTab } from './NowTab';
import { ShelfTab } from './ShelfTab';

const FALLBACK: ClubTab = 'agora';

type Params = { aba?: string; mes?: string; [QUICK_VOTING_PARAM]?: string };

function ClubSkeleton() {
  return (
    <View accessibilityLabel="Abrindo clube" className="gap-6 px-4 pt-4">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-64 w-full rounded-card" />
      <Skeleton className="h-11 w-full rounded-button" />
      <Skeleton className="h-40 w-full rounded-card" />
    </View>
  );
}

export function ClubPage({ slug: wanted, back }: { slug?: string; back?: boolean }) {
  const { club, clubs, selectClub, ready } = useApp();
  const { top } = useSafeAreaInsets();
  const target = wanted ? clubs.find((item) => item.slug === wanted) : club;
  const switching = !!target && target.id !== club?.id;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!switching || !target) return;
    selectClub(target.id).catch(() => setFailed(true));
  }, [selectClub, switching, target]);

  if (!ready || switching) {
    return (
      <View className="flex-1 bg-bg" style={{ paddingTop: top }}>
        {failed ? <EmptyState icon="cloud-off" title="Não foi possível abrir o clube" /> : <ClubSkeleton />}
      </View>
    );
  }
  if (!club || !target) {
    return (
      <View className="flex-1 justify-center bg-bg" style={{ paddingTop: top }}>
        <EmptyState
          icon="users-round"
          title="Clube indisponível"
          message="Você não participa deste clube ou ele foi arquivado. Confira seu convite ou escolha um dos seus clubes."
          action={<Button title="Ver meus clubes" onPress={() => go('/clubes')} />}
        />
      </View>
    );
  }
  return <ClubTabs key={club.id} slug={club.slug} back={back} />;
}

function ClubTabs({ slug, back }: { slug: string; back?: boolean }) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { club, clubRole, refresh } = useApp();
  const params = useLocalSearchParams<Params>();
  const { top } = useSafeAreaInsets();
  const room = useBottomRoom();
  const tint = useColor('accent');
  const pager = useRef<PagerView>(null);
  const requested: ClubTab = isClubTab(params.aba) ? params.aba : FALLBACK;
  const [tab, setTab] = useState<ClubTab>(requested);
  const [seen, setSeen] = useState<ReadonlySet<ClubTab>>(() => new Set([requested]));
  const [switcher, setSwitcher] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const quickRequested = params[QUICK_VOTING_PARAM] === QUICK_VOTING_START;
  const index = CLUB_TABS.indexOf(tab);

  const show = (next: ClubTab, move: boolean) => {
    setTab(next);
    setSeen((current) => (current.has(next) ? current : new Set([...current, next])));
    if (move) pager.current?.setPage(CLUB_TABS.indexOf(next));
  };

  const lastRequested = useRef(requested);
  useEffect(() => {
    if (lastRequested.current === requested) return;
    lastRequested.current = requested;
    show(requested, true);
  });

  const choose = (next: ClubTab, move: boolean) => {
    if (next === tab) return;
    show(next, move);
    lastRequested.current = next;
    router.setParams({ aba: next === FALLBACK ? undefined : next, [QUICK_VOTING_PARAM]: undefined });
  };

  const reload = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: keys.club(session) })]);
    } finally {
      setRefreshing(false);
    }
  };

  const content = (value: ClubTab) => {
    if (!seen.has(value)) return null;
    if (value === 'agora') return <NowTab slug={slug} onOpenMembers={() => choose('membros', true)} conversation={<ConversationCard slug={slug} />} />;
    if (value === 'votacao')
      return <VotingTab active={tab === 'votacao'} slug={slug} quickRequested={quickRequested} onQuickHandled={() => router.setParams({ [QUICK_VOTING_PARAM]: undefined })} />;
    if (value === 'membros') return <MembersTab slug={slug} />;
    return <ShelfTab slug={slug} month={params.mes ?? null} onMonth={(mes) => router.setParams({ mes })} />;
  };

  return (
    <View className="flex-1 bg-bg">
      <View className="flex-row items-center gap-1 bg-bg pr-3" style={{ paddingTop: top, height: top + 56, paddingLeft: back ? 4 : 16 }}>
        {back ? <IconButton icon="chevron-left" label="Voltar" variant="plain" onPress={() => goBack('/clube')} /> : null}
        <View className="mr-1">
          <ClubMark club={club!} size={32} />
        </View>
        <View className="min-w-0 flex-1 flex-row">
          <ClubTitle name={club!.name} onPress={() => setSwitcher(true)} />
        </View>
        {isClubManager(clubRole) ? <IconButton icon="settings-2" label="Ajustes do clube" variant="plain" onPress={() => go(`/c/${slug}/configuracoes`)} /> : null}
      </View>
      <View className="px-4 pt-2">
        <ChipRow label="Seções do clube">
          {CLUB_TABS.map((value) => (
            <Chip key={value} role="tab" label={clubTabLabels[value]} selected={value === tab} onPress={() => choose(value, true)} />
          ))}
        </ChipRow>
      </View>
      <PagerView ref={pager} style={{ flex: 1 }} initialPage={index} onPageSelected={(e) => choose(CLUB_TABS[e.nativeEvent.position] ?? FALLBACK, false)}>
        {CLUB_TABS.map((value) => (
          <ScrollView
            key={value}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room, gap: 24 }}
            refreshControl={<RefreshControl refreshing={refreshing} tintColor={tint} colors={[tint]} onRefresh={() => void reload()} />}
          >
            {content(value)}
          </ScrollView>
        ))}
      </PagerView>
      <ClubSwitcherSheet open={switcher} onClose={() => setSwitcher(false)} tab={tab} />
    </View>
  );
}
