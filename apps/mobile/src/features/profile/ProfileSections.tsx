import { useState, type ReactNode } from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { profileGenreLabel } from '@clube-do-jogo/domain';
import { GameCard } from '@/components/GameCard';
import { useGameHandlers } from '@/components/GameCollection';
import { BadgeShelf } from '@/features/badges/ClubBadges';
import { ListCard } from '@/features/diary/ListCard';
import { useLists, useProfileShowcase } from '@/state/diary-queries';
import { useProfile } from '@/state/profile-queries';
import { decorSquare, pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { PROFILE_SECTIONS, publicLists, type ProfileSection } from './profile-sections';
import { ReviewCard } from './ReviewCard';
import { useRecentGames, useReviews } from './use-public-logs';

const GAMES_SHOWN = 10;
const REVIEWS_SHOWN = 3;
const LISTS_SHOWN = 3;
const TAGS_SHOWN = 6;

export function ProfileSections({ userId }: { userId: string }) {
  const styles = useStyles();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { onPress } = useGameHandlers();
  const recent = useRecentGames(userId);
  const written = useReviews(userId);
  const lists = useLists(userId);
  const shared = publicLists(lists.data);
  const genres = useProfileShowcase(userId).data?.genres ?? [];
  const platforms = useProfile(userId).data?.platforms ?? [];
  const cardWidth = Math.min(150, Math.floor((width - spacing.lg - spacing.md * 3) / 3.25));

  const openAll = (section: ProfileSection) => router.push({ pathname: '/(app)/perfil/[id]/jogos', params: { id: userId, ver: section } });

  if (recent.query.isLoading || written.query.isLoading || lists.isLoading) return null;
  return (
    <View style={styles.sections}>
      {genres.length ? <Section title="Gêneros preferidos"><Tags labels={genres.map(profileGenreLabel)} /></Section> : null}
      {platforms.length ? <Section title="Consoles"><Tags labels={platforms.map(platform => platform.name)} /></Section> : null}
      {recent.games.length ? (
        <Section title={PROFILE_SECTIONS.jogos} onMore={recent.games.length > GAMES_SHOWN || recent.query.hasNextPage ? () => openAll('jogos') : undefined}>
          <FlatList
            horizontal
            data={recent.games.slice(0, GAMES_SHOWN)}
            keyExtractor={item => item.game.id}
            renderItem={({ item }) => <GameCard {...item} width={cardWidth} onPress={onPress} />}
            showsHorizontalScrollIndicator={false}
            initialNumToRender={4}
            style={styles.shelf}
            contentContainerStyle={styles.shelfContent}
          />
        </Section>
      ) : null}
      {written.reviews.length ? (
        <Section title={PROFILE_SECTIONS.resenhas} onMore={written.reviews.length > REVIEWS_SHOWN ? () => openAll('resenhas') : undefined}>
          {written.reviews.slice(0, REVIEWS_SHOWN).map(entry => <ReviewCard key={entry.id} entry={entry} />)}
        </Section>
      ) : null}
      {shared.length ? (
        <Section title={PROFILE_SECTIONS.listas} onMore={shared.length > LISTS_SHOWN ? () => openAll('listas') : undefined}>
          <View style={styles.lists}>
            {shared.slice(0, LISTS_SHOWN).map(list => <ListCard key={list.id} list={list} />)}
          </View>
        </Section>
      ) : null}
      <BadgeShelf userId={userId} own={false} />
    </View>
  );
}

function Tags({ labels }: { labels: readonly string[] }) {
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded || labels.length <= TAGS_SHOWN + 1 ? labels : labels.slice(0, TAGS_SHOWN);
  const hidden = labels.length - shown.length;
  return (
    <View style={styles.tags}>
      {shown.map(label => <View key={label} style={styles.tag}><Text style={styles.tagLabel} numberOfLines={1}>{label}</Text></View>)}
      {hidden ? (
        <Pressable onPress={() => setExpanded(true)} accessibilityRole="button" accessibilityLabel={`Mostrar mais ${hidden}`} hitSlop={4} style={pressedStyle(styles.tag, styles.tagMore)}>
          <Text style={[styles.tagLabel, styles.tagMoreLabel]}>+{hidden}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Section({ title, onMore, children }: { title: string; onMore?: () => void; children: ReactNode }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const heading = <Text style={styles.title} accessibilityRole="header">{title}</Text>;
  return (
    <View>
      {onMore ? (
        <Pressable
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={`Ver tudo em ${title}`}
          style={pressedStyle(styles.header)}
        >
          {heading}
          <Ionicons name="chevron-forward" size={20} color={colors.zinc400} />
        </Pressable>
      ) : <View style={styles.header}>{heading}</View>}
      {children}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  sections: { gap: spacing.xxl, marginTop: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  title: { ...typography.h3, fontSize: 19, color: colors.foreground },
  shelf: { marginHorizontal: -spacing.lg },
  shelfContent: { paddingHorizontal: spacing.lg, gap: spacing.md },
  lists: { gap: spacing.sm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: { justifyContent: 'center', minHeight: 36, maxWidth: '100%', paddingHorizontal: 14, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, ...decorSquare(decor) },
  tagLabel: { fontSize: 14, fontWeight: '600', color: colors.zinc300 },
  tagMore: { minWidth: 44, alignItems: 'center', backgroundColor: 'transparent' },
  tagMoreLabel: { color: colors.violet300 },
}));
