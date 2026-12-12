import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  categoryMatchesSearch,
  computeBolaoProgress,
  GOTY_EVENT_STATUS_OPTIONS,
  GOTY_SECTIONS,
  gotyCopy,
  canSaveGotyDeadline,
  gotyDeadlineFromInputValue,
  gotyDeadlineToInputValue,
  gotyLeaderboard,
  gotyNomineeOf,
  gotyPersonName,
  gotyProgressLine,
  gotyVerdict,
  gotyWinnerOf,
  myBolaoPicks,
  nextPendingCategory,
  orderedCategories,
  startsPlacement,
  type GotyCategory,
  type GotyEventPatch,
  type GotyEventStatus,
  type GotyFullState,
  type GotyLeaderboardEntry,
  type GotyPhase,
} from '@clube-do-jogo/domain';
import type { GotyActions } from '@clube-do-jogo/client';
import { useReduceMotion } from '@/lib/motion';
import { Icon, Text } from '@/ui/base';
import { Counts } from '@/ui/badges';
import { DateTimeField } from '@/ui/date-time-field';
import { Button } from '@/ui/button';
import { Segmented, Switch } from '@/ui/controls';
import { Disclosure } from '@/ui/disclosure';
import { SearchField } from '@/ui/fields';
import { Card, ListRow, ListSection, ListTitle } from '@/ui/list';
import { PlacementMedal } from '@/ui/medal';
import { AfterEntry } from '@/ui/page-entry';
import { Avatar, Poster } from '@/ui/media';
import { confirm } from '@/ui/overlayStore';
import { RowSelect } from '@/ui/select';
import { timing } from '@/theme/motion';
import { EmptySlot, NomineeArt, useToneText, VerdictMark } from './art';
import { bounded, GOTY_CATEGORIES_MAX } from '@/ui/bounded';

export function useBolao(state: GotyFullState, userId: string) {
  const mine = useMemo(() => myBolaoPicks(state.bolaoVotes, userId), [state.bolaoVotes, userId]);
  const progress = useMemo(() => computeBolaoProgress(state.categories, state.bolaoVotes.filter((vote) => vote.user_id === userId)), [state.categories, state.bolaoVotes, userId]);
  const ordered = useMemo(() => orderedCategories(state.categories), [state.categories]);
  return { mine, progress, ordered };
}

export function useMotionOff(): boolean {
  const system = useReducedMotion();
  const [preference] = useReduceMotion();
  return system || preference;
}

function Bar({ percent, scored }: { percent: number; scored: boolean }) {
  const off = useMotionOff();
  const width = useSharedValue(percent);
  useEffect(() => {
    width.set(off ? percent : withTiming(percent, { ...timing.glide, duration: 500 }));
  }, [off, percent, width]);
  const style = useAnimatedStyle(() => ({ width: `${width.get()}%` }));
  return (
    <View className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-fill-3">
      <Animated.View className={`h-full rounded-full ${scored ? 'bg-sys-green' : 'bg-accent'}`} style={style} />
    </View>
  );
}

function Progress({ phase, state, userId, me, announced, onContinue, actions }: { phase: GotyPhase; state: GotyFullState; userId: string; me: GotyLeaderboardEntry | null; announced: number; onContinue: () => void; actions: GotyActions }) {
  const { progress } = useBolao(state, userId);
  const [busy, setBusy] = useState(false);
  const tone = useToneText();
  const confirmedAt = state.bolaoSubmissions.find((item) => item.user_id === userId)?.confirmed_at ?? null;
  const open = phase === 'open';
  const missing = progress.missingCategoryIds.length;
  const scored = announced > 0 && me ? me : null;
  const line = gotyProgressLine({ phase, progress, confirmedAt, me, announced });
  const confirmGuesses = async () => {
    if (missing && !(await confirm({ title: gotyCopy.confirmWithBlanksTitle, message: gotyCopy.confirmWithBlanksMessage(missing), confirm: gotyCopy.confirm }))) return;
    await actions.setConfirmation(true);
  };
  return (
    <Card>
      <View accessibilityLabel={gotyCopy.progressLabel} className="p-4">
        <View className="flex-row items-baseline justify-between gap-3">
          <Text className="min-w-0 flex-1 text-headline text-label">
            {scored ? (
              <>
                <Text className="tabular">{scored.correctCount}</Text> {gotyCopy.correctCount(scored.correctCount)}
                <Text className="font-normal text-label-2"> {gotyCopy.announcedIn(announced)}</Text>
              </>
            ) : (
              <Text className="tabular">{gotyCopy.guessesOf(progress.answered, progress.total)}</Text>
            )}
          </Text>
          {confirmedAt && !scored ? (
            <View className="flex-row items-center gap-1">
              <Icon name="check" size={16} color={tone.positive} />
              <Text className="text-footnote font-semibold" color={tone.positive}>
                {gotyCopy.confirmed}
              </Text>
            </View>
          ) : null}
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={scored ? gotyCopy.correctBarLabel : gotyCopy.guessesBarLabel}
          accessibilityValue={{ min: 0, max: scored ? announced : progress.total, now: scored ? scored.correctCount : progress.answered }}
        >
          <Bar percent={scored ? Math.round((scored.correctCount / announced) * 100) : progress.percent} scored={Boolean(scored)} />
        </View>
        {scored ? (
          <Counts
            className="mt-3"
            items={[
              { value: `${scored.rank}º`, label: gotyCopy.placeUnit },
              { value: `${scored.accuracyPercent}%`, label: gotyCopy.accuracyUnit },
            ]}
          />
        ) : null}
        {line ? <Text className="mt-2 text-subhead text-label-2">{line}</Text> : null}
        {open ? (
          <View className="mt-4 flex-row items-center gap-2">
            {confirmedAt ? (
              <Button
                variant="gray"
                loading={busy}
                title={gotyCopy.reopen}
                onPress={() => {
                  setBusy(true);
                  void actions.setConfirmation(false).finally(() => setBusy(false));
                }}
              />
            ) : progress.answered > 0 ? (
              <Button variant={missing ? 'gray' : 'filled'} grow={missing ? undefined : 1} title={missing ? gotyCopy.confirm : gotyCopy.confirmGuesses} onPress={() => void confirmGuesses()} />
            ) : null}
            {missing > 0 && !confirmedAt ? (
              <Button grow={1} title={progress.answered === 0 ? gotyCopy.start : gotyCopy.cardContinue} iconAfter="chevron-right" onPress={onContinue} />
            ) : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}

function CategoryRow({ category, chosenId, onOpen }: { category: GotyCategory; chosenId: string | null; onOpen: () => void }) {
  const chosen = gotyNomineeOf(category, chosenId);
  const winner = gotyWinnerOf(category);
  return (
    <ListRow
      onPress={onOpen}
      chevron
      leading={<View className="my-1.5">{chosen ? <NomineeArt title={chosen.title} imageUrl={chosen.image_url} kind={chosen.nominee_kind} compact width={40} /> : <EmptySlot width={40} />}</View>}
      title={category.name_pt}
      subtitle={
        <>
          <Text className={chosen ? 'text-label-2' : 'text-label-3'}>{chosen ? chosen.title : gotyCopy.noGuess}</Text>
          {winner && winner.id !== chosen?.id ? <Text className="text-label-3"> · {gotyCopy.winnerLine(winner.title)}</Text> : null}
        </>
      }
      trailing={<VerdictMark value={gotyVerdict(category, chosenId)} />}
    />
  );
}

function SeeMore({ count, children }: { count: number; children: ReactNode }) {
  return (
    <Disclosure summary={<Text className="text-subhead font-medium text-accent-text">{gotyCopy.seeMore(count)}</Text>} triggerClassName="min-h-11 px-4" contentClassName="pt-1">
      {children}
    </Disclosure>
  );
}

function Ranking({ leaderboard, announced, total, userId, onInspect }: { leaderboard: GotyLeaderboardEntry[]; announced: number; total: number; userId: string; onInspect: (entry: GotyLeaderboardEntry) => void }) {
  const scored = announced > 0;
  const title = scored ? gotyCopy.rankingTitle : gotyCopy.guessingTitle;
  const head = leaderboard.slice(0, 5);
  const rest = leaderboard.slice(5);
  const row = (entry: GotyLeaderboardEntry, index: number, list: GotyLeaderboardEntry[]) => (
    <ListRow
      key={entry.user_id}
      onPress={() => onInspect(entry)}
      chevron={false}
      leading={
        <View className="flex-row items-center gap-3">
          {scored ? (
            <View style={{ opacity: startsPlacement(list, index) ? 1 : 0 }}>
              <PlacementMedal size="sm" value={entry.rank} />
            </View>
          ) : null}
          <Avatar src={entry.profile.avatar_url} crop={entry.profile.avatar_crop} name={entry.profile.name} size={36} />
        </View>
      }
      title={
        <>
          {gotyPersonName(entry.profile)}
          {entry.user_id === userId ? <Text className="text-footnote text-label-3"> {gotyCopy.you}</Text> : null}
        </>
      }
      subtitle={scored ? (entry.hitGoty ? gotyCopy.rankingHitMainCategory : undefined) : entry.confirmedAt ? gotyCopy.confirmed : undefined}
      trailing={
        <View className="items-end">
          <Text className="tabular text-headline text-label">{scored ? entry.correctCount : `${entry.votedCount}/${total}`}</Text>
          <Text className="text-caption text-label-2">{scored ? gotyCopy.correctCount(entry.correctCount) : gotyCopy.guessesUnit}</Text>
        </View>
      }
    />
  );
  if (!leaderboard.length)
    return (
      <ListSection title={title}>
        <Text className="px-4 py-3 text-subhead text-label-2">{gotyCopy.rankingEmpty}</Text>
      </ListSection>
    );
  return (
    <View>
      <ListSection
        title={title}
        aside={scored ? <Text className="tabular text-footnote text-label-3">{gotyCopy.announcedFraction(announced, total)}</Text> : undefined}
        footer={rest.length ? undefined : scored ? gotyCopy.rankingFooterScored : gotyCopy.rankingFooterUnscored}
      >
        {head.map(row)}
      </ListSection>
      {rest.length > 0 ? (
        <SeeMore count={rest.length}>
          <ListSection>{rest.map(row)}</ListSection>
        </SeeMore>
      ) : null}
    </View>
  );
}

function Admin({ state, announced, actions, isDemo }: { state: GotyFullState; announced: number; actions: GotyActions; isDemo: boolean }) {
  const saved = gotyDeadlineToInputValue(state.event.voting_closes_at);
  const [deadline, setDeadline] = useState(saved);
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const categories = orderedCategories(state.categories).filter((category) => categoryMatchesSearch(category, search));
  const update = (patch: GotyEventPatch) => void actions.updateEvent(patch);
  return (
    <Card>
      <Disclosure
        summary={
          <View className="min-w-0">
            <Text className="text-body text-label">{gotyCopy.adminTitle}</Text>
            <Text className="text-subhead text-label-2">{gotyCopy.adminSubtitle}</Text>
          </View>
        }
        meta={<Text className="tabular text-subhead text-label-2">{`${announced}/${state.categories.length}`}</Text>}
        triggerClassName="min-h-[3.25rem] px-4 py-2.5"
        contentClassName="gap-6 px-4 pb-4 pt-2"
      >
        <View className="gap-2">
          <ListTitle flush>{gotyCopy.adminBolao}</ListTitle>
          <Segmented<GotyEventStatus> block label={gotyCopy.adminStatusLabel} value={state.event.status} onChange={(status) => update({ status })} options={GOTY_EVENT_STATUS_OPTIONS} />
          <Text className="text-footnote text-label-3">{gotyCopy.statusHelp}</Text>
        </View>
        <View className="gap-3">
          <DateTimeField live label={gotyCopy.deadlineLabel} value={deadline} onChange={setDeadline} />
          <View className="flex-row flex-wrap gap-2">
            {state.event.voting_closes_at ? (
              <Button
                size="sm"
                variant="plain"
                title={gotyCopy.noDeadline}
                onPress={() => {
                  setDeadline('');
                  update({ votingClosesAt: null });
                }}
              />
            ) : null}
            <Button
              size="sm"
              title={gotyCopy.saveDeadline}
              disabled={!canSaveGotyDeadline(deadline, saved)}
              onPress={() => {
                const votingClosesAt = gotyDeadlineFromInputValue(deadline);
                if (votingClosesAt) update({ votingClosesAt });
              }}
            />
          </View>
        </View>
        <ListSection footer={gotyCopy.personalOpenFooter}>
          <ListRow title={gotyCopy.personalOpenLabel} trailing={<Switch label={gotyCopy.personalOpenLabel} value={state.event.personal_voting_open} onChange={(personalVotingOpen) => update({ personalVotingOpen })} />} />
        </ListSection>
        {isDemo ? null : (
          <View className="self-start">
            <Button
              variant="gray"
              size="sm"
              icon="refresh-cw"
              loading={syncing}
              title={gotyCopy.syncCovers}
              onPress={() => {
                setSyncing(true);
                void actions.syncCovers().finally(() => setSyncing(false));
              }}
            />
          </View>
        )}
        <View className="gap-2">
          <ListTitle flush>{gotyCopy.officialWinners}</ListTitle>
          <SearchField value={search} onChangeText={setSearch} accessibilityLabel={gotyCopy.searchCategoryLabel} placeholder={gotyCopy.searchCategoryPlaceholder} />
          <ListSection>
            {bounded(categories, GOTY_CATEGORIES_MAX).map((category) => {
              const winner = gotyWinnerOf(category);
              return (
                <ListRow
                  key={category.id}
                  leading={<View className="my-1.5">{winner ? <Poster thumb src={winner.image_url} title={winner.title} width={36} /> : <EmptySlot width={36} />}</View>}
                  title={category.name_pt}
                  trailing={
                    <RowSelect
                      label={gotyCopy.winnerOf(category.name_pt)}
                      placeholder={gotyCopy.setWinner}
                      value={category.winner_nominee_id || ''}
                      onValueChange={(value) => void actions.setWinner(category.id, value || null)}
                      options={[{ value: '', label: gotyCopy.noWinner }, ...category.nominees.map((nominee) => ({ value: nominee.id, label: nominee.title }))]}
                    />
                  }
                />
              );
            })}
          </ListSection>
        </View>
      </Disclosure>
    </Card>
  );
}

export function GotyBolao({ state, userId, isDemo, phase, audienceFilter, actions, onOpenCategory, onInspect }: { state: GotyFullState; userId: string; isDemo: boolean; phase: GotyPhase; audienceFilter: ReactNode; actions: GotyActions; onOpenCategory: (slug: string) => void; onInspect: (userId: string) => void }) {
  const { mine, ordered } = useBolao(state, userId);
  const announced = state.categories.filter((category) => category.winner_nominee_id).length;
  const leaderboard = useMemo(() => gotyLeaderboard(state), [state]);
  const me = leaderboard.find((entry) => entry.user_id === userId) ?? null;
  const ranking = (
    <View className="gap-3">
      {audienceFilter}
      <Ranking leaderboard={leaderboard} announced={announced} total={state.categories.length} userId={userId} onInspect={(entry) => onInspect(entry.user_id)} />
    </View>
  );
  const sourceUrl = state.event.source_url;
  const sections = GOTY_SECTIONS.flatMap((section) => {
    const categories = ordered.filter((category) => category.section === section.id);
    if (!categories.length) return [];
    const answered = categories.filter((category) => mine.has(category.id)).length;
    return [
      <ListSection key={section.id} title={section.label} aside={<Text className="tabular text-footnote text-label-3">{`${answered}/${categories.length}`}</Text>}>
        {bounded(categories, GOTY_CATEGORIES_MAX).map((category) => (
          <CategoryRow key={category.id} category={category} chosenId={mine.get(category.id) ?? null} onOpen={() => onOpenCategory(category.slug)} />
        ))}
      </ListSection>,
    ];
  });
  return (
    <View className="gap-6">
      <Progress
        phase={phase}
        state={state}
        userId={userId}
        me={me}
        announced={announced}
        actions={actions}
        onContinue={() => {
          const target = nextPendingCategory(ordered, mine, -1) ?? ordered[0];
          if (target) onOpenCategory(target.slug);
        }}
      />
      {phase === 'results' ? ranking : null}
      {sections.slice(0, 1)}
      {sections.length > 1 ? <AfterEntry className="gap-6">{sections.slice(1)}</AfterEntry> : null}
      <AfterEntry className="gap-6">
        {phase !== 'results' ? ranking : null}
        {sourceUrl ? (
          <Text className="px-4 text-footnote text-label-3">
            {gotyCopy.sourcePrefix}{' '}
            <Text accessibilityRole="link" className="font-medium text-accent-text" onPress={() => void Linking.openURL(sourceUrl)}>
              {gotyCopy.ceremonyHost}
            </Text>
            .
          </Text>
        ) : null}
      </AfterEntry>
      {state.canManage ? <Admin state={state} announced={announced} actions={actions} isDemo={isDemo} /> : null}
    </View>
  );
}
