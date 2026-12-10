import { useEffect, useMemo, type ReactNode } from 'react';
import { Linking, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import type { GameClubRelation } from '@clube-do-jogo/data';
import { useGameMugshots } from '@clube-do-jogo/client';
import { gameClubRelationsTitle, gameClubRelationView, type CatalogCredit, type GamePlatformChip } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Skeleton } from '@/ui/feedback';
import { Card, ListRow, ListSection, SectionHeader } from '@/ui/list';
import { HorizontalScroller } from '@/ui/scroller';
import { resolvedImages, resolvedMugshots } from './images';
import { imagesPath } from './paths';

const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/';
const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

export function CustomGameBadge({ clubName }: { clubName: string | null }) {
  return (
    <View accessibilityLabel={clubName ? `Jogo adicionado pelo ${clubName}. Só membros do clube veem.` : 'Jogo personalizado de um clube.'} className="mt-1.5 flex-row items-start gap-1 self-start rounded-[0.625rem] bg-fill-3 px-2 py-0.5">
      <Icon name="lock" size={12} color="label-2" />
      <Text className="shrink text-caption font-medium text-label-2">{clubName ? `Personalizado · ${clubName}` : 'Personalizado'}</Text>
    </View>
  );
}

export function GameGallery({ gameId, title, sources }: { gameId: string; title: string; sources: readonly string[] }) {
  const { width } = useWindowDimensions();
  const key = sources.join('\n');
  const images = useMemo(() => resolvedImages(key ? key.split('\n') : []), [key]);
  useEffect(() => {
    if (images.length) void Image.prefetch([...images], 'memory-disk');
  }, [images]);
  if (!images.length) return null;
  const single = images.length === 1;
  const cardWidth = single ? width - 32 : Math.round(width * 0.84);
  const cardHeight = Math.round(single ? (cardWidth * 9) / 16 : (cardWidth * 10) / 16);
  return (
    <View>
      <SectionHeader title="Galeria" />
      <View className="mt-2">
        <HorizontalScroller label={`Galeria de imagens de ${title}`}>
          {images.map((url, index) => (
            <Press key={`${url}-${index}`} label={`Abrir imagem ${index + 1} da galeria`} onPress={() => go(imagesPath(gameId, 'midia', index))} className="overflow-hidden rounded-card bg-fill-3" style={{ width: cardWidth, height: cardHeight }}>
              <Image source={url} accessibilityLabel={`Cena ${index + 1} de ${title}`} contentFit="cover" recyclingKey={url} style={{ width: cardWidth, height: cardHeight }} />
            </Press>
          ))}
        </HorizontalScroller>
      </View>
    </View>
  );
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <View className="min-w-0" style={{ width: wide ? '100%' : '50%', paddingRight: wide ? 0 : 12 }}>
      <Text className="text-footnote text-label-2">{label}</Text>
      {typeof children === 'string' ? <Text className="tabular mt-0.5 text-body">{children}</Text> : <View className="mt-0.5">{children}</View>}
    </View>
  );
}

function Credits({ credits }: { credits: readonly CatalogCredit[] }) {
  return (
    <View className="mt-2 flex-row flex-wrap gap-x-4 gap-y-1 px-4">
      {credits.map((credit) => (
        <Text key={credit.field} className="text-footnote text-label-3">
          {credit.field}:{' '}
          <Text accessibilityRole="link" onPress={() => open(credit.url)} className="text-footnote text-label-3 underline">
            {credit.label}
          </Text>
          {credit.license ? (
            <>
              {' '}· colaboradores da Wikipédia,{' '}
              <Text accessibilityRole="link" onPress={() => open(CC_BY_SA)} className="text-footnote text-label-3 underline">
                {credit.license}
              </Text>
            </>
          ) : null}
        </Text>
      ))}
    </View>
  );
}

export function GameInformation({ releaseYear, duration, genres, platforms, credits }: { releaseYear: number | null | undefined; duration: number | null | undefined; genres: readonly string[]; platforms: readonly GamePlatformChip[]; credits: readonly CatalogCredit[] | undefined }) {
  if (!(releaseYear || duration || genres.length || platforms.length)) return null;
  return (
    <View>
      <SectionHeader title="Informações" />
      <Card className="mt-2">
        <View className="flex-row flex-wrap gap-y-4 p-4">
          {releaseYear ? <Fact label="Lançamento">{String(releaseYear)}</Fact> : null}
          {duration ? <Fact label="Duração">{`cerca de ${duration} h`}</Fact> : null}
          {genres.length ? (
            <Fact label={genres.length === 1 ? 'Gênero' : 'Gêneros'} wide>
              {genres.join(' · ')}
            </Fact>
          ) : null}
          {platforms.length ? (
            <Fact label={platforms.length === 1 ? 'Plataforma' : 'Plataformas'} wide>
              <View className="flex-row flex-wrap gap-1.5 pt-0.5">
                {platforms.map((platform) => (
                  <View
                    key={platform.label}
                    accessibilityLabel={platform.owned ? `${platform.label} (você tem)` : platform.label}
                    className={`h-7 flex-row items-center gap-1 rounded-full px-2.5 ${platform.owned ? 'bg-sys-green/15' : 'bg-fill-3'}`}
                  >
                    {platform.owned ? <Icon name="circle-check-big" size={14} color="sys-green" /> : null}
                    <Text className={`text-subhead ${platform.owned ? 'font-medium text-sys-green' : ''}`}>{platform.label}</Text>
                  </View>
                ))}
              </View>
            </Fact>
          ) : null}
        </View>
      </Card>
      {credits?.length ? <Credits credits={credits} /> : null}
    </View>
  );
}

export function GameMugshots({ gameId, title, enabled }: { gameId: string; title: string; enabled: boolean }) {
  const { width } = useWindowDimensions();
  const query = useGameMugshots(gameId, enabled);
  const mugshots = useMemo(() => resolvedMugshots(query.data), [query.data]);
  useEffect(() => {
    if (mugshots.length) void Image.prefetch(mugshots.map((m) => m.image_url), 'memory-disk');
  }, [mugshots]);
  if (!enabled || (!query.isPending && !mugshots.length)) return null;
  const size = (width - 32 - 2 * 12) / 3;
  return (
    <View>
      <View style={{ opacity: query.isPending ? 0 : 1 }}>
        <SectionHeader title="Personagens" />
      </View>
      <View className="mt-3 flex-row flex-wrap" style={{ gap: 12 }}>
        {query.isPending
          ? [0, 1, 2].map((i) => (
              <View key={i} style={{ width: size, height: size }}>
                <Skeleton className="size-full rounded-card" />
              </View>
            ))
          : mugshots.map((mugshot, index) => (
              <View key={mugshot.id} style={{ width: size }}>
                <Press label={`Ampliar ${mugshot.name}`} onPress={() => go(imagesPath(gameId, 'personagens', index))} className="overflow-hidden rounded-card bg-fill-3">
                  <Image source={mugshot.image_url} contentFit="cover" recyclingKey={mugshot.image_url} style={{ width: size, height: size }} />
                </Press>
                <Text numberOfLines={1} className="mt-1.5 text-footnote">
                  {mugshot.name}
                </Text>
              </View>
            ))}
      </View>
      {!query.isPending ? <Text className="mt-3 text-footnote text-label-3">{`Personagens associados a ${title} pela IGDB.`}</Text> : null}
    </View>
  );
}

const RELATION_ICONS: Record<GameClubRelation['kind'], IconName> = { current: 'crown', voting: 'circle-check', past: 'history' };

export function GameClubRelations({ relations }: { relations: readonly GameClubRelation[] }) {
  if (!relations.length) return null;
  return (
    <ListSection title={gameClubRelationsTitle}>
      {relations.map((relation) => {
        const view = gameClubRelationView(relation);
        return <ListRow key={view.key} onPress={() => go(view.href)} leading={<Icon name={RELATION_ICONS[view.kind]} size={20} color="accent-text" />} title={view.title} subtitle={`${view.clubName} · ${view.detail}`} />;
      })}
    </ListSection>
  );
}
