import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFollowedRegistros, useGame, useGameClubRelations, useGameMediaEnrichment, useGameRegistros, useMyPlatforms } from '@clube-do-jogo/client';
import { GAME_STATUS_LABELS, gameDescriptionPreview, gameGalleryImages, gameHref, genreLabels, latestRegistro, orderedGamePlatforms, registroLabels, userErrorMessage } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go, goBack } from '@/lib/nav';
import { getMobileSiteUrl, imageUrl } from '@/platform';
import { useBottomRoom } from '@/shell/insets';
import { useColor } from '@/theme';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { ListSection } from '@/ui/list';
import { Poster } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { AverageRating } from '@/ui/rating';
import { registrosHref } from '@/components/game-menu';
import { FollowedRegistroRow, GameTiles, RegistroActions, RegistroRow } from '@/components/registros';
import type { RegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { GameAdminActions } from './GameAdminActions';
import { GameHero, heroHeight, OverMedia } from './GameHero';
import { CustomGameBadge, GameClubRelations, GameGallery, GameInformation, GameMugshots } from './GameSections';
import { imagesPath } from './paths';

function GameSkeleton() {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  return (
    <View accessibilityLabel="Carregando o jogo" className="flex-1">
      <View style={{ height: heroHeight(width, height, top) }} className="bg-fill-3 opacity-60" />
      <View className="-mt-16 flex-row items-end gap-4 px-4">
        <Skeleton className="aspect-[2/3] w-[6.5rem] rounded-card" />
        <View className="flex-1 gap-2 pb-0.5">
          <Skeleton className="h-7 w-4/5" />
          <Skeleton className="h-4 w-24" />
        </View>
      </View>
      <View className="mt-4 gap-2.5 px-4">
        <Skeleton className="h-11 rounded-button" />
        <Skeleton className="h-[3.75rem] rounded-card" />
      </View>
    </View>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View className="flex-1 justify-center">
      <View className="absolute left-3 top-3">
        <OverMedia icon="chevron-left" label="Voltar" onPress={() => goBack('/jogos')} />
      </View>
      {children}
    </View>
  );
}

export function GamePage({ id }: { id: string }) {
  const { userId, isDemo, clubs } = useApp();
  const signedIn = Boolean(userId) || isDemo;
  const gameQuery = useGame(id);
  const mineQuery = useGameRegistros(id);
  const followedQuery = useFollowedRegistros(id);
  const relationsQuery = useGameClubRelations(id, signedIn);
  const platformsQuery = useMyPlatforms();
  const { edit } = useGameActions();
  const room = useBottomRoom();
  const tint = useColor('accent');
  const [expanded, setExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const game = gameQuery.data;
  useGameMediaEnrichment(game);

  useEffect(() => {
    if (game?.merged_into) go(gameHref(game.merged_into), { replace: true });
  }, [game?.merged_into]);

  const ownedIds = useMemo(() => new Set((platformsQuery.data ?? []).map((p) => p.igdb_platform_id)), [platformsQuery.data]);

  const share = async () => {
    if (!game) return;
    const site = getMobileSiteUrl() ?? 'https://clubedojogo.prismasoft.net';
    const url = `${site}/jogos/${encodeURIComponent(game.id)}`;
    await Share.share({ title: game.title, message: `Veja ${game.title} no Clube do Jogo ${url}`, url }).catch(() => toast({ message: 'Não foi possível compartilhar.' }));
  };

  const refresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([gameQuery.refetch(), mineQuery.refetch(), followedQuery.refetch(), relationsQuery.refetch()]);
    setRefreshing(false);
  };

  if (!game && gameQuery.error)
    return (
      <Centered>
        <EmptyState
          icon="cloud-off"
          title="Não foi possível carregar o jogo"
          message={userErrorMessage(gameQuery.error, 'Verifique sua conexão e tente novamente.')}
          action={<Button variant="tinted" title="Tentar novamente" loading={gameQuery.isRefetching} onPress={() => void gameQuery.refetch()} />}
        />
      </Centered>
    );
  const mine = mineQuery.data ?? (mineQuery.error ? { status: null, registros: [] } : undefined);
  const mineReady = !signedIn || (mine !== undefined && (followedQuery.data !== undefined || !!followedQuery.error || isDemo));
  if (game === undefined || !mineReady) return <GameSkeleton />;
  if (!game)
    return (
      <Centered>
        <EmptyState icon="gamepad-2" title="Jogo não encontrado" />
      </Centered>
    );
  const registroGame: RegistroGame = { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null };
  const description = gameDescriptionPreview(game.description, 220);
  const ratingValue = game.average_rating === null || game.average_rating === undefined ? null : Math.max(0, Math.min(10, game.average_rating / 10));
  const platforms = orderedGamePlatforms(game, ownedIds);
  const genres = genreLabels(game.genres);
  const facts = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean);
  const latest = mine && (latestRegistro(mine.registros) ?? mine.registros[0]);
  const cover = imageUrl(game.image_url);
  const customClub = game.custom_club_id ? (clubs.find((c) => c.id === game.custom_club_id) ?? null) : undefined;
  return (
    <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: room }} refreshControl={<RefreshControl refreshing={refreshing} tintColor={tint} colors={[tint]} onRefresh={() => void refresh()} />}>
      <GameHero
        title={game.title}
        cover={game.image_url}
        trailer={game.trailer_url}
        leading={<OverMedia icon="chevron-left" label="Voltar" onPress={() => goBack('/jogos')} />}
        trailing={
          <View className="flex-row gap-2">
            <OverMedia icon="share-2" label="Compartilhar jogo" onPress={() => void share()} />
            <GameAdminActions game={game} />
          </View>
        }
      />
      <View className="px-4">
        <View className="-mt-16 flex-row items-end gap-4">
          <Press feedback="scale" disabled={!cover} label="Ampliar capa" onPress={() => go(imagesPath(game.id, 'capa'))} className="w-[6.5rem] shrink-0 self-start" style={{ elevation: 10, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 15, shadowOffset: { width: 0, height: 10 } }}>
            <Poster src={game.image_url} title={game.title} ratio={2 / 3} priority />
          </Press>
          <View className="min-w-0 flex-1 pb-0.5">
            <Text accessibilityRole="header" display className="text-title2">
              {game.title}
            </Text>
            {customClub !== undefined ? <CustomGameBadge clubName={customClub?.name ?? null} /> : null}
            <View className="mt-1 min-h-5 flex-row flex-wrap items-center gap-x-2">
              {facts.length ? <Text className="tabular text-subhead text-label-2">{facts.join(' · ')}</Text> : null}
              {ratingValue !== null ? (
                <>
                  {facts.length ? <Text className="text-subhead text-label-2">·</Text> : null}
                  <AverageRating value={ratingValue} className="text-subhead text-label-2" />
                </>
              ) : null}
            </View>
            {signedIn ? <Text className="min-h-5 text-subhead font-semibold">{mine?.status ? GAME_STATUS_LABELS[mine.status] : ''}</Text> : null}
          </View>
        </View>
        {signedIn && mine ? (
          <View className="mt-4 gap-2.5">
            <RegistroActions game={registroGame} registros={mine} />
            <GameTiles game={registroGame} status={mine.status} />
          </View>
        ) : null}
        {!signedIn ? (
          <View className="mt-5">
            <Button block icon="log-in" title="Entrar para registrar" onPress={() => go(`/entrar?next=${encodeURIComponent(`/jogos/${game.id}`)}`)} />
            <Text className="mt-2 text-center text-footnote text-label-2">Com uma conta você registra, avalia, favorita e monta listas.</Text>
          </View>
        ) : null}
        {signedIn && latest ? (
          <View className="mt-3">
            <Press feedback="none" label={registroLabels.all} onPress={() => go(registrosHref(game.id))} className="min-h-11 flex-row items-center justify-between gap-3 px-4">
              <Text accessibilityRole="header" className="text-subhead font-semibold text-label-2">
                {registroLabels.section}
              </Text>
              <Text className="text-subhead font-medium text-accent-text">{registroLabels.all}</Text>
            </Press>
            <ListSection>
              <RegistroRow registro={latest} onOpen={() => void edit(registroGame, latest)} />
            </ListSection>
          </View>
        ) : null}
        <View className="mt-6 gap-8">
          {signedIn && followedQuery.data?.length ? (
            <ListSection title={registroLabels.followed}>
              {followedQuery.data.map((followed) => (
                <FollowedRegistroRow key={followed.registro.id} followed={followed} />
              ))}
            </ListSection>
          ) : null}
          {description.text ? (
            <View>
              <Text numberOfLines={expanded ? undefined : 4} className="text-body text-label-2">
                {description.text}
              </Text>
              {description.hasMore ? (
                <Press feedback="none" label={expanded ? 'menos' : 'mais'} accessibilityState={{ expanded }} onPress={() => setExpanded((v) => !v)} className="mt-1 self-start py-1">
                  <Text className="text-subhead font-medium text-accent-text">{expanded ? 'menos' : 'mais'}</Text>
                </Press>
              ) : null}
            </View>
          ) : null}
          <GameGallery gameId={game.id} title={game.title} sources={gameGalleryImages(game)} />
          <GameInformation releaseYear={game.release_year} duration={game.duration_hours} genres={genres} platforms={platforms} credits={game.catalog_credits} />
          <GameMugshots gameId={game.id} title={game.title} enabled={!isDemo && !game.custom_club_id} />
          {signedIn ? <GameClubRelations relations={relationsQuery.data ?? []} /> : null}
        </View>
      </View>
    </ScrollView>
  );
}
