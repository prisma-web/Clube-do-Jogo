import { useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { gameHref, gotyVerdictLabel, openGameLabel, type GotyCategory, type GotyNomineeKind, type GotyVerdict } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { imageUrl } from '@/platform/config';
import { Icon, Text, type IconName } from '@/ui/base';
import { IconButton } from '@/ui/button';
import { catalogSource } from '@/ui/catalog-image';
import { Poster } from '@/ui/media';
import { hexMix, useColors, useDark, useRadius } from '@/theme';

const kindIcon: Record<GotyNomineeKind, IconName> = {
  game: 'gamepad-2',
  performance: 'mic-2',
  adaptation: 'film',
  creator: 'video',
  esports_athlete: 'trophy',
  esports_team: 'trophy',
  user_creation: 'users',
};

const glyphs: Record<string, IconName> = {
  'meu-goty': 'crown',
  'melhor-narrativa': 'book-open',
  'melhor-direcao-de-arte': 'palette',
  'melhor-trilha-sonora': 'music',
  'melhor-gameplay': 'gamepad-2',
  'maior-surpresa': 'zap',
  'melhor-multiplayer': 'users',
  'jogo-que-mais-marcou': 'heart',
  'maior-decepcao': 'thumbs-down',
};

export const glyphOf = (slug: string): IconName => glyphs[slug] ?? 'flame';

export function NomineeArt({ title, subtitle, imageUrl: src, kind = 'game', compact, width, radius }: { title: string; subtitle?: string | null; imageUrl?: string | null; kind?: GotyNomineeKind; compact?: boolean; width?: number; radius?: number }) {
  const card = useRadius('card');
  if (src?.trim()) return <Poster src={src} title={title} thumb={compact} width={width} radius={radius} className={width ? '' : 'w-full'} />;
  const corner = radius ?? (compact ? 8 : Math.max(0, card - 4));
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      className={`aspect-[3/4] overflow-hidden border-hairline border-separator bg-fill-3 ${compact ? 'items-center justify-center' : 'justify-between p-3'} ${width ? '' : 'w-full'}`}
      style={{ borderRadius: corner, width }}
    >
      <Icon name={kindIcon[kind] ?? 'award'} size={compact ? 16 : 20} color="label-3" />
      {compact ? null : (
        <Text numberOfLines={4} className="text-subhead font-medium text-label-2">
          {title}
        </Text>
      )}
    </View>
  );
}

export function EmptySlot({ width, glyph = 'plus', large }: { width?: number; glyph?: IconName; large?: boolean }) {
  const card = useRadius('card');
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`aspect-[3/4] items-center justify-center border border-dashed border-label-4 ${width ? '' : 'w-full'}`}
      style={{ width, borderRadius: width ? 8 : Math.max(0, card - 4) }}
    >
      <Icon name={glyph} size={large ? 28 : width ? 16 : 20} color="label-3" />
    </View>
  );
}

export function useToneText(): { positive: string; negative: string } {
  const [green, red, label] = useColors(['sys-green', 'sys-red', 'label'] as const);
  const share = useDark() ? 0.7 : 0.26;
  return { positive: hexMix(green, label, share), negative: hexMix(red, label, share) };
}

export function VerdictMark({ value }: { value: GotyVerdict }) {
  const tone = useToneText();
  if (!value) return null;
  const hit = value === 'hit';
  const color = hit ? tone.positive : tone.negative;
  return (
    <View className="shrink-0 flex-row items-center gap-1">
      <Icon name={hit ? 'check-circle-2' : 'x-circle'} size={16} color={color} />
      <Text className="text-footnote font-semibold" color={color}>
        {gotyVerdictLabel(value)}
      </Text>
    </View>
  );
}

export function GameInfoButton({ gameId, title, glass, className = '' }: { gameId: string; title: string; glass?: boolean; className?: string }) {
  return <IconButton icon="info" label={openGameLabel(title)} size="sm" variant={glass ? 'glass' : 'plain'} onPress={() => go(gameHref({ id: gameId }))} className={className} />;
}

const SHEET_PADDING = 32;
const NOMINEE_SHARE = 0.48;

export function usePrefetchCategories(categories: readonly GotyCategory[] | null) {
  const nomineeWidth = (useWindowDimensions().width - SHEET_PADDING) * NOMINEE_SHARE;
  const urls = (categories ?? []).flatMap((category) => category.nominees.map((nominee) => imageUrl(nominee.image_url))).flatMap((url) => (url ? [catalogSource(url, nomineeWidth)] : []));
  const key = urls.join('|');
  useEffect(() => {
    if (key) void Image.prefetch(key.split('|')).catch(() => undefined);
  }, [key]);
}
