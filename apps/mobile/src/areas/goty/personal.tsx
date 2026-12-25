import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import {
  computePersonalCommunityWall,
  coverIndex,
  gameHref,
  GOTY_WALL_TOP_GAMES,
  gotyCopy,
  gotyGamePageId,
  gotyPersonName,
  gotySharedPickCount,
  pickMetaLine,
  titleKey,
  type GotyCommunityGameSummary,
  type GotyCommunityMemberShowcase,
  type GotyFullState,
  type GotyPersonalCategory,
  type GotyPersonalPick,
  linkPath,
} from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Counts } from '@/ui/badges';
import { Button } from '@/ui/button';
import { Chip, ChipRow } from '@/ui/controls';
import { Disclosure } from '@/ui/disclosure';
import { Card, ListRow, ListSection, ListTitle } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { AfterEntry } from '@/ui/page-entry';
import { PersonAvatarStack } from '@/ui/people';
import { Sheet } from '@/ui/sheet';
import { useRatingStarColor } from '@/theme';
import { EmptySlot, GameInfoButton, glyphOf } from './art';
import { bounded, GOTY_CATEGORIES_MAX } from '@/ui/bounded';

type Cover = ReturnType<typeof coverIndex>;

function Grid({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row flex-wrap justify-between" style={{ rowGap: 20 }}>
      {children}
    </View>
  );
}

function Cell({ children }: { children: ReactNode }) {
  return (
    <View className="relative min-w-0" style={{ width: '48%' }}>
      {children}
    </View>
  );
}

export function GotyPersonal({ state, everyone, userId, audienceFilter, category, onCategory, onPick, onOpenGame, onOpenMember }: { state: GotyFullState; everyone: GotyFullState; userId: string; audienceFilter: ReactNode; category: string; onCategory: (id: string) => void; onPick: (category: GotyPersonalCategory) => void; onOpenGame: (key: string) => void; onOpenMember: (userId: string) => void }) {
  const open = state.event.personal_voting_open;
  const star = useRatingStarColor();
  const cover = useMemo(() => coverIndex(state.categories), [state.categories]);
  const myPicks = useMemo(() => state.personalPicks.filter((pick) => pick.user_id === userId), [state.personalPicks, userId]);
  const myPick = useMemo(() => new Map(myPicks.map((pick) => [pick.category_id, pick])), [myPicks]);
  const [main, ...others] = state.personalCategories;
  const mainPick = main ? (myPick.get(main.id) ?? null) : null;
  const mainGameId = gotyGamePageId(mainPick?.game_id);
  const choose = open ? onPick : undefined;
  return (
    <View className="gap-8">
      <View className="gap-3">
        <View className="flex-row items-baseline justify-between gap-3 px-1">
          <Text display accessibilityRole="header" className="text-title3 text-label">
            {gotyCopy.yourPicks}
          </Text>
          <Text className="tabular text-footnote text-label-2">{gotyCopy.picksOf(myPicks.length, state.personalCategories.length)}</Text>
        </View>
        {!open ? <Text className="px-1 text-subhead text-label-2">{gotyCopy.personalClosed}</Text> : null}
        {main ? (
          <Card>
            <View className="flex-row items-center gap-4 p-4">
              <Press feedback="scale" disabled={!open} label={mainPick ? gotyCopy.changePickLabel(main.name, mainPick.game_title) : gotyCopy.choosePickLabel(main.name)} onPress={() => choose?.(main)} style={{ width: 112 }}>
                {mainPick ? <Poster src={cover(mainPick)} title={mainPick.game_title} width={112} /> : <EmptySlot glyph={glyphOf(main.slug)} large />}
              </Press>
              <View className="min-w-0 flex-1">
                <View className="flex-row items-center gap-1.5">
                  <Icon name="crown" size={16} color={star} />
                  <Text className="text-footnote font-medium text-label-2">{main.name}</Text>
                </View>
                <Text display className="mt-1 text-title3 text-label">
                  {mainPick ? mainPick.game_title : gotyCopy.mainPickPrompt}
                </Text>
                <Text numberOfLines={3} className="mt-1 text-subhead text-label-2">
                  {mainPick ? pickMetaLine(mainPick, { platforms: 1 }) : main.description}
                </Text>
                {open || (mainPick && mainGameId) ? (
                  <View className="mt-3 flex-row items-center gap-1">
                    {open ? <Button size="sm" variant={mainPick ? 'gray' : 'filled'} title={mainPick ? gotyCopy.change : gotyCopy.choose} onPress={() => onPick(main)} /> : null}
                    {mainPick && mainGameId ? <GameInfoButton gameId={mainGameId} title={mainPick.game_title} /> : null}
                  </View>
                ) : null}
              </View>
            </View>
          </Card>
        ) : null}
        <View className="pt-2">
          <Grid>
            {bounded(others, GOTY_CATEGORIES_MAX).map((item) => {
              const pick = myPick.get(item.id) ?? null;
              const pickGameId = gotyGamePageId(pick?.game_id);
              return (
                <Cell key={item.id}>
                  <Press feedback="scale" disabled={!open} label={pick ? gotyCopy.changePickLabel(item.name, pick.game_title) : gotyCopy.choosePickLabel(item.name)} onPress={() => choose?.(item)}>
                    {pick ? <Poster src={cover(pick)} title={pick.game_title} className="w-full" /> : <EmptySlot glyph={glyphOf(item.slug)} />}
                    <View className="mt-2 flex-row items-start gap-1">
                      <View className="mt-px">
                        <Icon name={glyphOf(item.slug)} size={12} color="label-2" />
                      </View>
                      <Text numberOfLines={2} className="min-w-0 flex-1 text-caption text-label-2">
                        {item.name}
                      </Text>
                    </View>
                    <Text numberOfLines={1} className={`mt-0.5 text-footnote ${pick ? 'font-medium text-label' : open ? 'text-accent-text' : 'text-label-3'}`}>
                      {pick ? pick.game_title : open ? gotyCopy.choose : gotyCopy.noPick}
                    </Text>
                  </Press>
                  {pick && pickGameId ? <GameInfoButton gameId={pickGameId} title={pick.game_title} glass className="absolute left-1.5 top-1.5" /> : null}
                </Cell>
              );
            })}
          </Grid>
        </View>
      </View>
      <AfterEntry>
      <Wall state={state} everyone={everyone} userId={userId} audienceFilter={audienceFilter} cover={cover} myPicks={myPicks} category={category} onCategory={onCategory} onChoose={choose && main ? () => choose(main) : undefined} onOpenGame={onOpenGame} onOpenMember={onOpenMember} />
      </AfterEntry>
    </View>
  );
}

function Wall({ state, userId, audienceFilter, cover, myPicks, category: categoryParam, onCategory, onChoose, onOpenGame, onOpenMember }: { state: GotyFullState; everyone: GotyFullState; userId: string; audienceFilter: ReactNode; cover: Cover; myPicks: GotyPersonalPick[]; category: string; onCategory: (id: string) => void; onChoose?: () => void; onOpenGame: (key: string) => void; onOpenMember: (userId: string) => void }) {
  const category = state.personalCategories.some((item) => item.id === categoryParam) ? categoryParam : 'all';
  const myTitles = useMemo(() => new Set(myPicks.map((pick) => titleKey(pick.game_title))), [myPicks]);
  const fullWall = useMemo(() => computePersonalCommunityWall(state.personalPicks, state.personalCategories, state.profiles), [state.personalCategories, state.personalPicks, state.profiles]);
  const wall = useMemo(
    () => (category === 'all' ? fullWall : computePersonalCommunityWall(state.personalPicks.filter((pick) => pick.category_id === category), state.personalCategories, state.profiles)),
    [category, fullWall, state.personalCategories, state.personalPicks, state.profiles],
  );
  const total = state.personalCategories.length;
  const head = wall.topGames.slice(0, GOTY_WALL_TOP_GAMES);
  const rest = wall.topGames.slice(GOTY_WALL_TOP_GAMES);
  const gameCard = (summary: GotyCommunityGameSummary, index: number) => {
    const pageId = gotyGamePageId(summary.game_id);
    return (
      <Cell key={summary.key}>
        <Press feedback="scale" label={`${summary.title}, ${gotyCopy.people(summary.uniqueMembersCount)}`} onPress={() => onOpenGame(summary.key)}>
          <View>
            <Poster src={cover(summary)} title={summary.title} className="w-full" />
            <View className="absolute left-1.5 top-1.5 min-w-6 flex-row items-center justify-center gap-1 rounded-button px-1.5 py-0.5" style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}>
              {index === 0 && category === 'all' && summary.uniqueMembersCount > 1 ? <Icon name="crown" size={12} color="#ffffff" /> : null}
              <Text className="tabular text-caption font-semibold" color="#ffffff">
                {summary.uniqueMembersCount}
              </Text>
            </View>
          </View>
          <Text numberOfLines={2} className="mt-2 text-footnote font-medium text-label">
            {summary.title}
          </Text>
          <View className="mt-1 min-h-5 flex-row items-center gap-1.5">
            <PersonAvatarStack people={summary.members} max={3} size={20} ring="bg" />
            {myTitles.has(titleKey(summary.title)) ? (
              <Text numberOfLines={1} className="min-w-0 flex-1 text-caption text-accent-text">
                {gotyCopy.youToo}
              </Text>
            ) : null}
          </View>
        </Press>
        {pageId ? <GameInfoButton gameId={pageId} title={summary.title} glass className="absolute right-1.5 top-1.5" /> : null}
      </Cell>
    );
  };
  return (
    <View className="gap-4">
      <View className="px-1">
        <Text display accessibilityRole="header" className="text-title3 text-label">
          {gotyCopy.wallTitle}
        </Text>
        {fullWall.totalParticipants ? (
          <Counts
            className="mt-2"
            items={[
              { value: fullWall.totalParticipants, label: gotyCopy.peopleUnit(fullWall.totalParticipants) },
              { value: fullWall.totalPicks, label: gotyCopy.picksUnit(fullWall.totalPicks) },
            ]}
          />
        ) : (
          <Text className="mt-0.5 text-subhead text-label-2">{gotyCopy.wallEmptyIntro}</Text>
        )}
      </View>
      {audienceFilter}
      {fullWall.totalPicks > 0 ? (
        <ChipRow label={gotyCopy.wallCategoryLabel}>
          <Chip role="radio" label={gotyCopy.wallAll} selected={category === 'all'} onPress={() => onCategory('')} />
          {bounded(state.personalCategories, GOTY_CATEGORIES_MAX).map((item) => (
            <Chip key={item.id} role="radio" icon={glyphOf(item.slug)} label={item.name} selected={category === item.id} onPress={() => onCategory(item.id)} />
          ))}
        </ChipRow>
      ) : null}
      {wall.topGames.length === 0 ? (
        <Card>
          <View className="items-start gap-3 p-4">
            <Text className="text-subhead text-label-2">{fullWall.totalPicks ? gotyCopy.wallEmptyCategory : gotyCopy.wallEmpty}</Text>
            {onChoose ? <Button size="sm" variant="tinted" title={gotyCopy.wallMakeYours} onPress={onChoose} /> : null}
          </View>
        </Card>
      ) : (
        <View>
          <ListTitle>{gotyCopy.wallTopTitle}</ListTitle>
          <Grid>{head.map(gameCard)}</Grid>
          {rest.length > 0 ? (
            <Disclosure summary={<Text className="text-subhead font-medium text-accent-text">{gotyCopy.seeMore(rest.length)}</Text>} triggerClassName="mt-2 min-h-11 px-1" contentClassName="pt-3">
              <Grid>{rest.map((summary, index) => gameCard(summary, index + GOTY_WALL_TOP_GAMES))}</Grid>
            </Disclosure>
          ) : null}
        </View>
      )}
      {fullWall.memberShowcases.length > 0 ? (
        <ListSection title={gotyCopy.showcasesTitle}>
          {fullWall.memberShowcases.map((showcase) => {
            const shared = gotySharedPickCount(showcase, userId, myTitles);
            const featured = showcase.mainGotyPick ?? showcase.picks[0]?.pick ?? null;
            return (
              <ListRow
                key={showcase.user_id}
                onPress={() => onOpenMember(showcase.user_id)}
                leading={<Avatar src={showcase.profile.avatar_url} crop={showcase.profile.avatar_crop} name={showcase.profile.name} size={36} />}
                title={
                  <>
                    {gotyPersonName(showcase.profile)}
                    {showcase.user_id === userId ? <Text className="text-footnote text-label-3"> {gotyCopy.you}</Text> : null}
                  </>
                }
                subtitle={showcase.mainGotyPick ? showcase.mainGotyPick.game_title : gotyCopy.categoriesOf(showcase.picksCount, total)}
                trailing={
                  <>
                    <Counts align="center" items={[{ value: shared, label: gotyCopy.inCommon }]} />
                    {featured ? (
                      <View className="my-1.5">
                        <Poster thumb src={cover(featured)} title={featured.game_title} width={32} />
                      </View>
                    ) : null}
                  </>
                }
              />
            );
          })}
        </ListSection>
      ) : null}
    </View>
  );
}

export function GameSheet({ state, gameKey, onClose }: { state: GotyFullState; gameKey: string | null; onClose: () => void }) {
  const cover = useMemo(() => coverIndex(state.categories), [state.categories]);
  const game = useMemo(() => (gameKey ? (computePersonalCommunityWall(state.personalPicks, state.personalCategories, state.profiles).topGames.find((item) => item.key === gameKey) ?? null) : null), [gameKey, state]);
  const [shown, setShown] = useState(game);
  if (game && game !== shown) setShown(game);
  const current = game ?? shown;
  const pageId = gotyGamePageId(current?.game_id);
  return (
    <Sheet open={Boolean(game)} onClose={onClose} size="half" title={current?.title || gotyCopy.gameFallback} description={current ? gotyCopy.people(current.uniqueMembersCount) : undefined}>
      {current ? (
        <View className="gap-4 px-4 pb-2 pt-1">
          {pageId ? (
            <Card>
              <Press feedback="row" label={gotyCopy.openGamePage} onPress={() => go(gameHref({ id: pageId }))} className="flex-row items-center gap-3 p-3">
                <Poster thumb src={cover(current)} title={current.title} width={48} />
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="text-headline text-label">
                    {current.title}
                  </Text>
                  <Text className="text-subhead font-medium text-accent-text">{gotyCopy.openGamePage}</Text>
                </View>
              </Press>
            </Card>
          ) : null}
          <ListSection>
            {current.picks.map((detail) => (
              <ListRow
                key={`${detail.user_id}:${detail.category_id}`}
                onPress={() => go(linkPath('perfil', { id: detail.user_id }))}
                chevron={false}
                leading={
                  <View className="my-1.5">
                    <Avatar src={detail.profile.avatar_url} crop={detail.profile.avatar_crop} name={detail.profile.name} size={36} />
                  </View>
                }
                title={gotyPersonName(detail.profile)}
                subtitle={detail.category_name}
                trailing={<Icon name={glyphOf(detail.category_slug)} size={14} color="label-2" />}
              />
            ))}
          </ListSection>
        </View>
      ) : null}
    </Sheet>
  );
}

export function MemberSheet({ state, everyone, userId, memberId, onClose }: { state: GotyFullState; everyone: GotyFullState; userId: string; memberId: string | null; onClose: () => void }) {
  const cover = useMemo(() => coverIndex(state.categories), [state.categories]);
  const myTitles = useMemo(() => new Set(state.personalPicks.filter((pick) => pick.user_id === userId).map((pick) => titleKey(pick.game_title))), [state.personalPicks, userId]);
  const member = useMemo<GotyCommunityMemberShowcase | null>(
    () => (memberId ? (computePersonalCommunityWall(everyone.personalPicks, everyone.personalCategories, everyone.profiles).memberShowcases.find((item) => item.user_id === memberId) ?? null) : null),
    [everyone, memberId],
  );
  const [shown, setShown] = useState(member);
  if (member && member !== shown) setShown(member);
  const current = member ?? shown;
  const total = state.personalCategories.length;
  const name = gotyPersonName(current?.profile);
  return (
    <Sheet open={Boolean(member)} onClose={onClose} size="half" title={current ? gotyCopy.personalOf(name) : gotyCopy.tabPersonal} description={current ? gotyCopy.categoriesOf(current.picksCount, total) : undefined}>
      {current ? (
        <View className="gap-4 px-4 pb-2 pt-1">
          <Press feedback="row" label={name} onPress={() => go(linkPath('perfil', { id: current.user_id }))} className="flex-row items-center gap-3">
            <Avatar src={current.profile.avatar_url} crop={current.profile.avatar_crop} name={current.profile.name} size={40} />
            <Text numberOfLines={1} className="min-w-0 flex-1 text-headline text-label">
              {name}
            </Text>
          </Press>
          <ListSection>
            {bounded(current.picks, GOTY_CATEGORIES_MAX).map(({ category, pick }) => {
              const shared = current.user_id !== userId && myTitles.has(titleKey(pick.game_title));
              const pickGameId = gotyGamePageId(pick.game_id);
              return (
                <ListRow
                  key={category.id}
                  onPress={pickGameId ? () => go(gameHref({ id: pickGameId })) : undefined}
                  chevron={false}
                  leading={
                    <View className="my-1.5">
                      <Poster thumb src={cover(pick)} title={pick.game_title} width={40} />
                    </View>
                  }
                  title={pick.game_title}
                  subtitle={category.name}
                  trailing={
                    <>
                      <Icon name={glyphOf(category.slug)} size={14} color="label-2" />
                      {shared ? <Text className="text-footnote text-accent-text">{gotyCopy.inCommon}</Text> : null}
                    </>
                  }
                />
              );
            })}
          </ListSection>
        </View>
      ) : null}
    </Sheet>
  );
}
