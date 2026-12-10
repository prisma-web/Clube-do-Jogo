import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  gameHref,
  gotyCopy,
  gotyGamePageId,
  gotyGuessAdvanceMs,
  gotyGuessAdvanceTarget,
  gotyLeaderboard,
  gotyNomineeOf,
  gotyPersonName,
  gotyVerdict,
  gotyWinnerOf,
  orderedCategories,
  sectionLabel,
  type GotyCategory,
  type GotyFullState,
  type GotyNominee,
  type GotyPhase,
} from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Counts } from '@/ui/badges';
import { Button, IconButton } from '@/ui/button';
import { ListRow, ListSection } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { Sheet } from '@/ui/sheet';
import { timing } from '@/theme/motion';
import { useRadius, useRatingStarColor } from '@/theme';
import { EmptySlot, GameInfoButton, NomineeArt, usePrefetchCategories, VerdictMark } from './art';
import { useBolao, useMotionOff } from './bolao';

function NomineeChoice({ nominee, chosen, isWinner, dimmed, open, onChoose }: { nominee: GotyNominee; chosen: boolean; isWinner: boolean; dimmed: boolean; open: boolean; onChoose: () => void }) {
  const off = useMotionOff();
  const card = useRadius('card');
  const shown = useSharedValue(chosen ? 1 : 0);
  useEffect(() => {
    shown.set(off ? (chosen ? 1 : 0) : withTiming(chosen ? 1 : 0, { ...timing.quick, duration: 150 }));
  }, [chosen, off, shown]);
  const ring = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const gameId = gotyGamePageId(nominee.game_id);
  return (
    <View className="relative min-w-0" style={{ width: '48%', opacity: dimmed ? 0.5 : 1 }}>
      <Press feedback="scale" disabled={!open} label={nominee.subtitle ? `${nominee.title}, ${nominee.subtitle}` : nominee.title} accessibilityRole="radio" accessibilityState={{ checked: chosen, disabled: !open }} onPress={onChoose}>
        <View>
          <NomineeArt title={nominee.title} subtitle={nominee.subtitle} imageUrl={nominee.image_url} kind={nominee.nominee_kind} />
          <Animated.View pointerEvents="none" className="absolute inset-0 border-2 border-accent" style={[{ borderRadius: Math.max(0, card - 4) }, ring]} />
          {chosen ? (
            <View className="absolute right-1.5 top-1.5 size-6 items-center justify-center rounded-full bg-accent-solid">
              <Icon name="check" size={16} strokeWidth={3} color="accent-fg" />
            </View>
          ) : null}
          {isWinner ? (
            <View className="absolute inset-x-1.5 bottom-1.5 flex-row items-center justify-center gap-1 rounded-button px-2 py-0.5" style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}>
              <Icon name="crown" size={14} color="#ffffff" />
              <Text className="text-caption font-semibold" color="#ffffff">
                {gotyCopy.winnerBadge}
              </Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={2} className={`mt-2 text-footnote text-label ${chosen ? 'font-semibold' : ''}`}>
          {nominee.title}
        </Text>
        {nominee.subtitle ? (
          <Text numberOfLines={1} className="mt-0.5 text-caption text-label-3">
            {nominee.subtitle}
          </Text>
        ) : null}
      </Press>
      {gameId ? <GameInfoButton gameId={gameId} title={nominee.title} glass className="absolute left-1.5 top-1.5" /> : null}
    </View>
  );
}

export function GuessSheet({ state, userId, phase, slug, onSlug, onClose, onSelectVote }: { state: GotyFullState; userId: string; phase: GotyPhase; slug: string | null; onSlug: (slug: string) => void; onClose: () => void; onSelectVote: (categoryId: string, nomineeId: string) => void }) {
  const { mine, progress, ordered } = useBolao(state, userId);
  const off = useMotionOff();
  const star = useRatingStarColor();
  const open = phase === 'open';
  const index = Math.max(0, ordered.findIndex((category) => category.slug === slug));
  const category = slug ? (ordered[index] ?? null) : null;
  const [shown, setShown] = useState<GotyCategory | null>(null);
  if (category && category !== shown) setShown(category);
  const current = category ?? shown;
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelAdvance = () => {
    if (advance.current) clearTimeout(advance.current);
    advance.current = null;
  };
  useEffect(() => () => cancelAdvance(), []);
  usePrefetchCategories(useMemo(() => (current ? ordered.slice(index, index + 3) : null), [current, index, ordered]));

  const step = (target: GotyCategory | undefined) => {
    cancelAdvance();
    if (target) onSlug(target.slug);
  };
  const close = () => {
    cancelAdvance();
    onClose();
  };

  const chosenId = current ? (mine.get(current.id) ?? null) : null;
  const winner = current ? gotyWinnerOf(current) : null;
  const last = index === ordered.length - 1;

  function choose(nomineeId: string) {
    if (!current) return;
    haptic.tick();
    const target = gotyGuessAdvanceTarget(ordered, mine, index, current.id, nomineeId);
    onSelectVote(current.id, nomineeId);
    if (!target) return;
    cancelAdvance();
    advance.current = setTimeout(() => step(target), gotyGuessAdvanceMs(off));
  }

  return (
    <Sheet
      open={Boolean(category)}
      onClose={close}
      size="full"
      scrollKey={current?.id}
      title={current?.name_pt ?? ''}
      description={current ? gotyCopy.guessPosition(index + 1, ordered.length, sectionLabel(current.section)) : undefined}
      footer={
        current ? (
          <View className="flex-row items-center gap-2">
            <IconButton icon="chevron-left" label={gotyCopy.previousCategory} disabled={index === 0} onPress={() => step(ordered[index - 1])} />
            <Text className="tabular min-w-0 flex-1 text-center text-footnote text-label-2">{gotyCopy.guessesOf(progress.answered, progress.total)}</Text>
            {last ? (
              <Button title={gotyCopy.finish} onPress={close} />
            ) : (
              <Button variant={chosenId || !open ? 'filled' : 'gray'} onPress={() => step(ordered[index + 1])}>
                <View className="flex-row items-center gap-1">
                  <Text className={`text-body font-semibold ${chosenId || !open ? 'text-accent-fg' : 'text-label'}`}>{chosenId || !open ? gotyCopy.nextCategory : gotyCopy.skipCategory}</Text>
                  <Icon name="chevron-right" size={18} color={chosenId || !open ? 'accent-fg' : 'label'} />
                </View>
              </Button>
            )}
          </View>
        ) : null
      }
    >
      {current ? (
        <View className="px-4 pb-2 pt-1">
          {current.description ? <Text className="text-subhead text-label-2">{current.description}</Text> : null}
          <Text className="mt-1 text-footnote text-label-3">{current.name}</Text>
          {winner || phase === 'closed' ? (
            <View className="mt-3 min-h-6 flex-row flex-wrap items-center gap-x-2">
              {winner ? (
                <>
                  <Icon name="crown" size={16} color={star} fill />
                  <Text className="min-w-0 text-subhead text-label">{gotyCopy.winnerLine(winner.title)}</Text>
                  <VerdictMark value={gotyVerdict(current, chosenId)} />
                </>
              ) : (
                <Text className="text-subhead text-label-2">{gotyCopy.closedAwaitingWinner}</Text>
              )}
            </View>
          ) : null}
          <View accessibilityRole="radiogroup" accessibilityLabel={current.name_pt} className="mt-4 flex-row flex-wrap justify-between" style={{ rowGap: 20 }}>
            {current.nominees.map((nominee) => {
              const chosen = nominee.id === chosenId;
              const isWinner = nominee.id === current.winner_nominee_id;
              return <NomineeChoice key={nominee.id} nominee={nominee} chosen={chosen} isWinner={isWinner} dimmed={Boolean(winner) && !isWinner && !chosen} open={open} onChoose={() => choose(nominee.id)} />;
            })}
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

export function InspectSheet({ personId, state, onClose }: { personId: string | null; state: GotyFullState; onClose: () => void }) {
  const entry = useMemo(() => (personId ? (gotyLeaderboard(state).find((item) => item.user_id === personId) ?? null) : null), [personId, state]);
  const [shown, setShown] = useState(entry);
  if (entry && entry !== shown) setShown(entry);
  const person = entry ?? shown;
  const picks = useMemo(() => new Map(state.bolaoVotes.filter((vote) => vote.user_id === person?.user_id).map((vote) => [vote.category_id, vote.nominee_id])), [person, state.bolaoVotes]);
  const ordered = useMemo(() => orderedCategories(state.categories), [state.categories]);
  const name = gotyPersonName(person?.profile);
  return (
    <Sheet open={Boolean(entry)} onClose={onClose} size="half" title={gotyCopy.guessesOfPerson(name)}>
      {person ? (
        <View className="gap-4 px-4 pb-2 pt-1">
          <View className="flex-row items-center gap-3">
            <Press feedback="row" label={name} onPress={() => go(`/perfil/${person.user_id}`)} className="min-w-0 flex-1 flex-row items-center gap-3">
              <Avatar src={person.profile.avatar_url} crop={person.profile.avatar_crop} name={person.profile.name} size={40} />
              <Text numberOfLines={1} className="min-w-0 flex-1 text-headline text-label">
                {name}
              </Text>
            </Press>
            <Counts
              align="center"
              items={[{ value: `${person.votedCount}/${state.categories.length}`, label: gotyCopy.guessesUnit }, ...(person.announcedCount ? [{ value: String(person.correctCount), label: gotyCopy.correctCount(person.correctCount) }] : [])]}
            />
          </View>
          <ListSection>
            {ordered.map((category) => {
              const pick = gotyNomineeOf(category, picks.get(category.id));
              const winner = gotyWinnerOf(category);
              const pickGameId = gotyGamePageId(pick?.game_id);
              return (
                <ListRow
                  key={category.id}
                  leading={
                    <View className="my-1.5">
                      {pick ? (
                        <Press feedback="scale" disabled={!pickGameId} label={pick.title} onPress={() => pickGameId && go(gameHref(pickGameId))}>
                          <NomineeArt title={pick.title} imageUrl={pick.image_url} kind={pick.nominee_kind} compact width={36} />
                        </Press>
                      ) : (
                        <EmptySlot width={36} />
                      )}
                    </View>
                  }
                  title={<Text className="text-subhead text-label-2">{category.name_pt}</Text>}
                  subtitle={
                    <>
                      <Text className={pick ? 'text-label' : 'text-label-3'}>{pick ? pick.title : gotyCopy.noGuess}</Text>
                      {winner && winner.id !== pick?.id ? <Text className="text-label-3"> · {gotyCopy.winnerLine(winner.title)}</Text> : null}
                    </>
                  }
                  trailing={<VerdictMark value={gotyVerdict(category, pick?.id)} />}
                />
              );
            })}
          </ListSection>
        </View>
      ) : null}
    </Sheet>
  );
}
