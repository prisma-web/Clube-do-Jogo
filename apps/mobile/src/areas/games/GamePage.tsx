import { useEffect, useMemo, useState } from 'react';
import { Share, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from 'expo-router';
import { gamePreview, useFollowedRegistros, useGame, useGameClubRelations, useGameMediaEnrichment, useGameRegistros, useMyPlatforms } from '@clube-do-jogo/client';
import { GAME_STATUS_LABELS, type GameStatus, gameDescriptionPreview, gameGalleryImages, gameHref, genreLabels, latestRegistro, orderedGamePlatforms, registroLabels, userErrorMessage, gamePageLabels, type LinkTarget } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go, goBack } from '@/lib/nav';
import { imageUrl } from '@/platform';
import { siteLink } from '@/components/route-link';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton, useReveal } from '@/ui/feedback';
import { bounded } from '@/ui/bounded';
import { FOLLOWED_REGISTROS_LIMIT } from '@clube-do-jogo/data';
import { ListSection, ListTitle } from '@/ui/list';
import { Poster, usePosterRadius } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { AfterEntry } from '@/ui/page-entry';
import { AverageRating } from '@/ui/rating';
import { MediaScreen } from '@/ui/screen';
import { registrosHref } from '@/components/game-menu';
import { FollowedRegistroRow, GameTiles, RegistroActions, RegistroRow } from '@/components/registros';
import type { RegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { GameAdminActions } from './GameAdminActions';
import { GameHero, HERO_COVER_WIDTH, heroHeight, OverMedia } from './GameHero';
import { CustomGameBadge, GameClubRelations, GameGallery, GameInformation, GameMugshots } from './GameSections';
import { imagesPath } from './paths';
import { TrailerDock, useTrailer } from './TrailerDock';

function GameTopSkeleton() {
  const posterRadius = usePosterRadius();
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  return (
    <View accessibilityLabel="Carregando o jogo">
      <Skeleton className="w-full rounded-none" style={{ height: heroHeight(width, height, top) }} />
      <View className="-mt-16 flex-row items-end gap-4 px-4">
        <Skeleton className="aspect-[2/3] w-[6.5rem]" style={{ borderRadius: posterRadius }} />
        <View className="flex-1 gap-2 pb-0.5">
          <Skeleton className="h-7 w-4/5" />
          <Skeleton className="h-4 w-24" />
        </View>
      </View>
    </View>
  );
}

function GameRestSkeleton() {
  const { width } = useWindowDimensions();
  const card = Math.round(width * 0.84);
  return (
    <View>
      <View className="mt-4 gap-2.5 px-4">
        <Skeleton className="h-11 rounded-button" />
        <Skeleton className="h-[3.75rem] rounded-card" />
      </View>
      <View className="mt-6 gap-8 px-4">
        <Skeleton className="h-[5.5rem] w-full" />
        <View>
          <View className="h-8 justify-center">
            <Skeleton className="h-5 w-24" />
          </View>
          <Skeleton className="mt-2 rounded-card" style={{ width: card, height: Math.round((card * 10) / 16), marginBottom: 4 }} />
        </View>
        <View>
          <View className="h-8 justify-center">
            <Skeleton className="h-5 w-32" />
          </View>
          <Skeleton className="mt-2 h-[10.5rem] w-full rounded-card" />
        </View>
      </View>
    </View>
  );
}

function GameTop({ game, trailer, rating, status, signedIn, badge }: { game: { id: string; title: string; image_url?: string | null; release_year?: number | null; duration_hours?: number | null }; trailer: ReturnType<typeof useTrailer>; rating: number | null; status: GameStatus | null | undefined; signedIn: boolean; badge?: React.ReactNode }) {
  const cover = imageUrl(game.image_url);
  const facts = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean);
  return (
    <>
      <GameHero title={game.title} cover={game.image_url ?? null} trailer={trailer} />
      <View className="-mt-16 flex-row items-end gap-4 px-4">
        <Press feedback="scale" disabled={!cover} label="Ampliar capa" onPress={() => go(imagesPath(game.id, 'capa'))} className="shrink-0 self-start" style={{ width: HERO_COVER_WIDTH, elevation: 10, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 15, shadowOffset: { width: 0, height: 10 } }}>
          <Poster src={game.image_url} title={game.title} ratio={2 / 3} width={HERO_COVER_WIDTH} hero />
        </Press>
        <View className="min-w-0 flex-1 pb-0.5">
          <Text accessibilityRole="header" display className="text-title2">
            {game.title}
          </Text>
          {badge}
          <View className="mt-1 min-h-5 flex-row flex-wrap items-center gap-x-2">
            {facts.length ? <Text className="tabular text-subhead text-label-2">{facts.join(' · ')}</Text> : null}
            {rating !== null ? (
              <>
                {facts.length ? <Text className="text-subhead text-label-2">·</Text> : null}
                <AverageRating value={rating} className="text-subhead text-label-2" />
              </>
            ) : null}
          </View>
          {signedIn ? <Text className="min-h-5 text-subhead font-semibold">{status ? GAME_STATUS_LABELS[status] : ''}</Text> : null}
        </View>
      </View>
    </>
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

export function GamePage({ id, target }: { id: string; target?: LinkTarget }) {
  const { userId, isDemo, clubs } = useApp();
  const signedIn = Boolean(userId) || isDemo;
  const gameQuery = useGame(id);
  const mineQuery = useGameRegistros(id);
  const followedQuery = useFollowedRegistros(id);
  const relationsQuery = useGameClubRelations(id, signedIn);
  const platformsQuery = useMyPlatforms();
  const { edit } = useGameActions();
  const [expanded, setExpanded] = useState(false);
  const game = gameQuery.data;
  useGameMediaEnrichment(game);

  useEffect(() => {
    if (game?.merged_into) go(gameHref({ id: game.merged_into }), { replace: true });
  }, [game?.merged_into]);

  const ownedIds = useMemo(() => new Set((platformsQuery.data ?? []).map((p) => p.igdb_platform_id)), [platformsQuery.data]);

  const share = async () => {
    const url = siteLink('jogo', { id: game?.id ?? id, slug: game?.slug ?? target?.slug });
    await Share.share({ title: game?.title, message: game ? `Veja ${game.title} no Clube do Jogo ${url}` : url, url }).catch(() => toast({ message: 'Não foi possível compartilhar.' }));
  };
  const back = <OverMedia icon="chevron-left" label="Voltar" onPress={() => goBack('/jogos')} />;
  const shareButton = <OverMedia icon="share-2" label="Compartilhar jogo" onPress={() => void share()} />;

  const refresh = () => Promise.allSettled([gameQuery.refetch(), mineQuery.refetch(), followedQuery.refetch(), relationsQuery.refetch()]);

  const mine = mineQuery.data ?? (mineQuery.error ? { status: null, registros: [] } : undefined);
  const mineReady = !signedIn || (mine !== undefined && (followedQuery.data !== undefined || !!followedQuery.error || isDemo));
  const loading = (game === undefined && !gameQuery.error) || (game !== undefined && !mineReady);
  const reveal = useReveal(loading);
  const [preview] = useState(() => (game ? null : gamePreview(id)));
  const known = game ?? (gameQuery.error ? null : preview);
  const trailer = useTrailer(game?.trailer_url ?? null, useIsFocused());
  const { videoId } = trailer;
  const overlay = trailer.playing && videoId ? <TrailerDock videoId={videoId} onUnavailable={trailer.fail} /> : null;
  const ratingValue = !game || game.average_rating === null || game.average_rating === undefined ? null : Math.max(0, Math.min(10, game.average_rating / 10));
  const customClub = game?.custom_club_id ? (clubs.find((c) => c.id === game.custom_club_id) ?? null) : undefined;
  const frame = known ? <GameTop game={known} trailer={trailer} rating={ratingValue} status={mine?.status} signedIn={signedIn} badge={customClub !== undefined ? <CustomGameBadge clubName={customClub?.name ?? null} /> : null} /> : null;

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
  if (reveal.holding)
    return (
      <MediaScreen leading={back} trailing={<View className="flex-row gap-2">{shareButton}</View>} frame={frame} overlay={overlay}>
        {reveal.hold(
          <>
            {known ? null : <GameTopSkeleton />}
            <GameRestSkeleton />
          </>,
        )}
      </MediaScreen>
    );
  if (!game)
    return (
      <Centered>
        <EmptyState icon="gamepad-2" title={gamePageLabels.notFound} />
      </Centered>
    );
  const registroGame: RegistroGame = { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null };
  const description = gameDescriptionPreview(game.description, 220);
  const platforms = orderedGamePlatforms(game, ownedIds);
  const genres = genreLabels(game.genres);
  const latest = mine && (latestRegistro(mine.registros) ?? mine.registros[0]);
  return (
    <MediaScreen
      onRefresh={refresh}
      leading={back}
      trailing={
        <View className="flex-row gap-2">
          {shareButton}
          <GameAdminActions game={game} />
        </View>
      }
      frame={frame}
      overlay={overlay}
    >
      <View className="px-4">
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
              <Press feedback="none" label={registroLabels.all} onPress={() => go(registrosHref(game.id))} className="min-h-11 justify-end">
                <ListTitle aside={<Text className="text-subhead font-medium text-accent-text">{registroLabels.all}</Text>}>{registroLabels.section}</ListTitle>
              </Press>
              <ListSection>
                <RegistroRow registro={latest} onOpen={() => void edit(registroGame, latest)} />
              </ListSection>
            </View>
          ) : null}
          <View className="mt-6 gap-8">
            {signedIn && followedQuery.data?.length ? (
              <ListSection title={registroLabels.followed}>
                {bounded(followedQuery.data, FOLLOWED_REGISTROS_LIMIT).map((followed) => (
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
            <AfterEntry className="gap-8">
              <GameGallery gameId={game.id} title={game.title} sources={gameGalleryImages(game)} />
              <GameInformation releaseYear={game.release_year} duration={game.duration_hours} genres={genres} platforms={platforms} credits={game.catalog_credits} />
              <GameMugshots gameId={game.id} title={game.title} enabled={!isDemo && !game.custom_club_id} />
              {signedIn ? <GameClubRelations relations={relationsQuery.data ?? []} /> : null}
            </AfterEntry>
          </View>
      </View>
    </MediaScreen>
  );
}
