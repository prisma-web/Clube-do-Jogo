import { useState } from 'react';
import { ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFollowedRegistros, useGame, useGameRegistros } from '@clube-do-jogo/client';
import { GAME_STATUS_LABELS, gameDescriptionPreview, genreLabels, latestRegistro, platformLabel, registroLabels, userErrorMessage, type Game } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go, goBack } from '@/lib/nav';
import { getMobileSiteUrl } from '@/platform';
import { useBottomRoom } from '@/shell/insets';
import { useColor } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { ListSection, SectionHeader } from '@/ui/list';
import { Poster } from '@/ui/media';
import { AverageRating } from '@/ui/rating';
import { registrosHref } from '@/components/game-menu';
import { FollowedRegistroRow, GameTiles, RegistroActions, RegistroRow } from '@/components/registros';
import type { RegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { toast } from '@/ui/overlayStore';

function youtubeId(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) return parsed.pathname.slice(1) || null;
    return parsed.searchParams.get('v') || parsed.pathname.split('/').filter(Boolean).pop() || null;
  } catch {
    return null;
  }
}

function OverMedia({ icon, label, onPress }: { icon: 'chevron-left' | 'share-2'; label: string; onPress: () => void }) {
  return (
    <Press label={label} onPress={onPress} className="size-9 items-center justify-center rounded-full bg-black/40">
      <Icon name={icon} size={icon === 'chevron-left' ? 20 : 18} strokeWidth={icon === 'chevron-left' ? 2.4 : 2} color="#ffffff" />
    </Press>
  );
}

function Hero({ game, onShare }: { game: Game; onShare: () => void }) {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const bg = useColor('bg').slice(0, 7);
  const [failed, setFailed] = useState<string | null>(null);
  const id = youtubeId(game.trailer_url);
  const shot = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  const art = game.image_url && game.image_url !== '/game-placeholder.svg' ? game.image_url : null;
  const source = shot && failed !== shot ? shot : art && failed !== art ? art : null;
  const h = Math.min((width * 9) / 16, height * 0.44) + top;
  const hue = [...game.title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
  return (
    <View style={{ height: h }} className="overflow-hidden">
      {source ? (
        <Image
          source={source}
          accessible={false}
          contentFit="cover"
          contentPosition={{ top: '28%', left: '50%' }}
          blurRadius={source === shot ? 0 : 5}
          onError={() => setFailed(source)}
          style={{ position: 'absolute', inset: 0, transform: [{ scale: source === shot ? 1 : 1.08 }] }}
        />
      ) : (
        <View style={{ position: 'absolute', inset: 0, experimental_backgroundImage: `linear-gradient(160deg, hsl(${hue}, 35%, 26%), hsl(${hue}, 20%, 10%))` }} />
      )}
      {source && source !== shot ? <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.38)' }} /> : null}
      <View style={{ position: 'absolute', inset: 0, experimental_backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.35), rgba(0,0,0,0) 40%, ${bg}00 55%, ${bg})` }} />
      <View className="absolute inset-x-0 flex-row items-start justify-between gap-2 p-3" style={{ top }}>
        <OverMedia icon="chevron-left" label="Voltar" onPress={() => goBack('/jogos')} />
        <OverMedia icon="share-2" label="Compartilhar jogo" onPress={onShare} />
      </View>
    </View>
  );
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <View className="min-w-0" style={{ width: wide ? '100%' : '50%', paddingRight: wide ? 0 : 12 }}>
      <Text className="text-footnote text-label-2">{label}</Text>
      {typeof children === 'string' ? <Text className="mt-0.5 text-body">{children}</Text> : <View className="mt-0.5">{children}</View>}
    </View>
  );
}

function GameSkeleton() {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  return (
    <View accessibilityLabel="Carregando o jogo" className="flex-1 bg-bg">
      <View style={{ height: Math.min((width * 9) / 16, height * 0.44) + top }} className="bg-fill-3 opacity-60" />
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

export function GamePage({ id }: { id: string }) {
  const { userId, isDemo } = useApp();
  const signedIn = Boolean(userId);
  const gameQuery = useGame(id);
  const mineQuery = useGameRegistros(id);
  const followedQuery = useFollowedRegistros(id);
  const { edit } = useGameActions();
  const room = useBottomRoom();
  const [expanded, setExpanded] = useState(false);
  const game = gameQuery.data;

  const share = async () => {
    if (!game) return;
    const site = getMobileSiteUrl() ?? 'https://clubedojogo.prismasoft.net';
    const url = `${site}/jogos/${encodeURIComponent(game.id)}`;
    await Share.share({ title: game.title, message: `Veja ${game.title} no Clube do Jogo ${url}`, url }).catch(() => toast({ message: 'Não foi possível compartilhar.' }));
  };

  if (!game && gameQuery.error)
    return (
      <View className="flex-1 justify-center bg-bg">
        <EmptyState
          icon="cloud-off"
          title="Não foi possível carregar o jogo"
          message={userErrorMessage(gameQuery.error, 'Verifique sua conexão e tente novamente.')}
          action={<Button variant="tinted" title="Tentar novamente" loading={gameQuery.isRefetching} onPress={() => void gameQuery.refetch()} />}
        />
      </View>
    );
  const mine = mineQuery.data ?? (mineQuery.error ? { status: null, registros: [] } : undefined);
  const mineReady = !signedIn || (mine !== undefined && (followedQuery.data !== undefined || !!followedQuery.error || isDemo));
  if (game === undefined || !mineReady) return <GameSkeleton />;
  if (!game)
    return (
      <View className="flex-1 justify-center bg-bg">
        <EmptyState icon="gamepad-2" title="Jogo não encontrado" />
      </View>
    );
  const registroGame: RegistroGame = { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null };
  const description = gameDescriptionPreview(game.description, 220);
  const ratingValue = game.average_rating === null || game.average_rating === undefined ? null : Math.max(0, Math.min(10, game.average_rating / 10));
  const platforms = Array.from(new Set((game.platforms || []).map(platformLabel)));
  const genres = genreLabels(game.genres);
  const facts = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean);
  const hasInformation = Boolean(game.release_year || game.duration_hours || genres.length || platforms.length);
  const latest = mine && (latestRegistro(mine.registros) ?? mine.registros[0]);
  return (
    <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ paddingBottom: room }}>
      <Hero game={game} onShare={() => void share()} />
      <View className="px-4">
        <View className="-mt-16 flex-row items-end gap-4">
          <View className="w-[6.5rem] shrink-0 self-start" style={{ elevation: 10, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 15, shadowOffset: { width: 0, height: 10 } }}>
            <Poster src={game.image_url} title={game.title} ratio={2 / 3} priority />
          </View>
          <View className="min-w-0 flex-1 pb-0.5">
            <Text accessibilityRole="header" display className="text-title2">
              {game.title}
            </Text>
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
          {hasInformation ? (
            <View>
              <SectionHeader title="Informações" />
              <View className="mt-2 flex-row flex-wrap gap-y-4 rounded-card bg-surface-card p-4">
                {game.release_year ? <Fact label="Lançamento">{String(game.release_year)}</Fact> : null}
                {game.duration_hours ? <Fact label="Duração">{`cerca de ${game.duration_hours} h`}</Fact> : null}
                {genres.length ? (
                  <Fact label={genres.length === 1 ? 'Gênero' : 'Gêneros'} wide>
                    {genres.join(' · ')}
                  </Fact>
                ) : null}
                {platforms.length ? (
                  <Fact label={platforms.length === 1 ? 'Plataforma' : 'Plataformas'} wide>
                    <View className="flex-row flex-wrap gap-1.5 pt-0.5">
                      {platforms.map((p) => (
                        <View key={p} className="h-7 items-center justify-center rounded-full bg-fill-3 px-2.5">
                          <Text className="text-subhead">{p}</Text>
                        </View>
                      ))}
                    </View>
                  </Fact>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}
