import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { gameCardFacts, type GameCardFacts, type RankingItem } from '@clube-do-jogo/domain';
import { gameCoverUrl, mediaUrl } from '@/lib/media';
import { radii, spacing, themedStyles, useThemeColors, useThemeDecor } from '@/theme';

const HOLO = 'linear-gradient(115deg, rgba(255,255,255,0) 34%, rgba(255,120,220,0.16) 43%, rgba(255,255,255,0.34) 50%, rgba(110,220,255,0.16) 57%, rgba(255,255,255,0) 66%)';
const PLATE = 'rgba(8,8,12,0.68)';

export type CardArt = { kind: 'window'; uri: string } | { kind: 'full' } | { kind: 'pending' };

export function cardArt(screenshots: readonly string[] | null | undefined): CardArt {
  if (screenshots == null) return { kind: 'pending' };
  const uri = mediaUrl(screenshots.find(url => url?.trim()));
  return uri ? { kind: 'window', uri } : { kind: 'full' };
}

export function hoursLabel(hours: number): string {
  return `~${Math.max(1, Math.round(hours))} h`;
}

export function cardAccessibilityLabel(item: RankingItem): string {
  const facts = gameCardFacts(item.game);
  const platforms = facts.platforms.join(', ') + (facts.morePlatforms ? ` e mais ${facts.morePlatforms}` : '');
  return [item.game.title, facts.year, facts.genres.join(', '), platforms, facts.hours ? hoursLabel(facts.hours) : null]
    .filter(Boolean)
    .join('. ');
}

function Holo({ width, dragX, dragY }: { width: number; dragX: SharedValue<number> | null; dragY: SharedValue<number> | null }) {
  const styles = useStyles();
  const holoStyle = useAnimatedStyle(() => {
    const x = dragX ? dragX.get() : 0;
    const y = dragY ? dragY.get() : 0;
    return {
      opacity: 0.35 + Math.min(0.45, (Math.abs(x) + Math.abs(y) * 0.5) / Math.max(width, 1)),
      transform: [{ translateX: -width * 0.75 + x * 0.8 - y * 0.35 }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.holo, { width: width * 2.5 }, holoStyle]} />;
}

function Facts({ facts, onArt }: { facts: GameCardFacts; onArt: boolean }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const strong = onArt ? colors.white : colors.foreground;
  const soft = onArt ? 'rgba(255,255,255,0.78)' : colors.zinc300;
  const hasStats = facts.year !== null || facts.hours !== null;
  return (
    <>
      {facts.genres.length ? (
        <View style={styles.tags}>
          {facts.genres.map(genre => (
            <View key={genre} style={[styles.tag, onArt && styles.tagOnArt]}>
              <Text style={[styles.tagLabel, { color: strong }]} numberOfLines={1}>{genre}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {facts.platforms.length ? (
        <View style={styles.factRow}>
          <Ionicons name="game-controller-outline" size={15} color={soft} />
          <Text style={[styles.factText, { color: soft }]} numberOfLines={1}>{facts.platforms.join(' · ')}</Text>
          {facts.morePlatforms ? (
            <View style={[styles.more, onArt && styles.tagOnArt]}>
              <Text style={[styles.moreLabel, { color: strong }]}>+{facts.morePlatforms}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {hasStats ? (
        <View style={[styles.stats, { borderTopColor: onArt ? 'rgba(255,255,255,0.18)' : colors.hairline }]}>
          {facts.year !== null ? (
            <View style={styles.stat}>
              <Ionicons name="calendar-outline" size={15} color={soft} />
              <Text style={[styles.statText, { color: strong }]}>{facts.year}</Text>
            </View>
          ) : null}
          {facts.hours !== null ? (
            <View style={styles.stat}>
              <Ionicons name="time-outline" size={15} color={soft} />
              <Text style={[styles.statText, { color: strong }]}>{hoursLabel(facts.hours)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function NameBar({ title, year, accent, onArt }: { title: string; year: number | null; accent: string; onArt: boolean }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={[styles.nameBar, onArt && styles.plate]}>
      <Text style={[styles.title, { color: onArt ? colors.white : colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {title}
      </Text>
      {year !== null ? <Text style={[styles.year, { color: onArt ? colors.white : accent }]}>{year}</Text> : null}
    </View>
  );
}

export const QuickVoteCardFace = memo(function QuickVoteCardFace({ item, art, width, dragX, dragY }: {
  item: RankingItem;
  art: CardArt;
  width: number;
  dragX: SharedValue<number> | null;
  dragY: SharedValue<number> | null;
}) {
  const colors = useThemeColors();
  const decor = useThemeDecor();
  const styles = useStyles();
  const facts = gameCardFacts(item.game);
  const accent = decor?.ink ?? colors.amber300;
  const cover = gameCoverUrl(item.game.image_url);

  if (art.kind === 'full') {
    return (
      <View style={[styles.body, styles.fullBody]}>
        <Image source={{ uri: cover }} style={styles.fill} contentFit="cover" transition={0} />
        <Holo width={width} dragX={dragX} dragY={dragY} />
        <NameBar title={item.game.title} year={facts.year} accent={accent} onArt />
        <View style={[styles.panel, styles.plate, styles.fullPanel]}>
          <Facts facts={facts} onArt />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.body}>
      <NameBar title={item.game.title} year={facts.year} accent={accent} onArt={false} />
      <View style={[styles.window, { borderColor: accent }]}>
        <Image
          source={{ uri: art.kind === 'window' ? art.uri : cover }}
          style={styles.fill}
          contentFit="cover"
          contentPosition={art.kind === 'window' ? 'center' : 'top'}
          transition={0}
        />
        <Holo width={width} dragX={dragX} dragY={dragY} />
      </View>
      <View style={styles.panel}>
        <Facts facts={facts} onArt={false} />
      </View>
    </View>
  );
});

const useStyles = themedStyles(colors => ({
  body: { flex: 1, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.surface, padding: spacing.sm, gap: spacing.sm },
  fullBody: { justifyContent: 'space-between', backgroundColor: colors.black },
  fill: { ...StyleSheet.absoluteFill },
  holo: { position: 'absolute', top: 0, bottom: 0, left: 0, experimental_backgroundImage: HOLO },
  nameBar: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, paddingHorizontal: spacing.xs, minHeight: 30 },
  plate: { backgroundColor: PLATE, borderRadius: radii.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  title: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '800' },
  year: { fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  window: { aspectRatio: 4 / 3, borderRadius: radii.sm, borderWidth: 2, overflow: 'hidden', backgroundColor: colors.surfaceSoft },
  panel: { flex: 1, gap: spacing.sm, justifyContent: 'flex-end', paddingHorizontal: spacing.xs },
  fullPanel: { flex: 0, paddingVertical: spacing.sm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, maxHeight: 56, overflow: 'hidden' },
  tag: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.full, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  tagOnArt: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.2)' },
  tagLabel: { fontSize: 12, fontWeight: '700' },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  factText: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  more: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radii.full, backgroundColor: colors.surfaceSoft },
  moreLabel: { fontSize: 11, fontWeight: '800' },
  stats: { flexDirection: 'row', gap: spacing.lg, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  stat: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statText: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
}));
