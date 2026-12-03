import type { ReactNode } from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { GameCard } from '@/components/GameCard';
import { useGameHandlers } from '@/components/GameCollection';
import { BadgeShelf } from '@/features/badges/ClubBadges';
import { ListCard } from '@/features/diary/ListCard';
import { useLists } from '@/state/diary-queries';
import { pressedStyle, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { PROFILE_SECTIONS, publicLists, type ProfileSection } from './profile-sections';
import { ReviewCard } from './ReviewCard';
import { useRecentGames, useReviews } from './use-public-logs';

const GAMES_SHOWN = 10;
const REVIEWS_SHOWN = 3;
const LISTS_SHOWN = 3;

export function ProfileSections({ userId }: { userId: string }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { onPress } = useGameHandlers();
  const recent = useRecentGames(userId);
  const written = useReviews(userId);
  const lists = useLists(userId);
  const shared = publicLists(lists.data);
  const cardWidth = Math.min(150, Math.floor((width - spacing.lg - spacing.md * 3) / 3.25));

  if (recent.query.isLoading || written.query.isLoading || lists.isLoading) return null;
  return (
    <View style={styles.sections}>
      {recent.games.length ? (
        <Section userId={userId} section="jogos" more={recent.games.length > GAMES_SHOWN || recent.query.hasNextPage}>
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
        <Section userId={userId} section="resenhas" more={written.reviews.length > REVIEWS_SHOWN}>
          {written.reviews.slice(0, REVIEWS_SHOWN).map(entry => <ReviewCard key={entry.id} entry={entry} />)}
        </Section>
      ) : null}
      {shared.length ? (
        <Section userId={userId} section="listas" more={shared.length > LISTS_SHOWN}>
          <View style={styles.lists}>
            {shared.slice(0, LISTS_SHOWN).map(list => <ListCard key={list.id} list={list} />)}
          </View>
        </Section>
      ) : null}
      <BadgeShelf userId={userId} own={false} />
    </View>
  );
}

function Section({ userId, section, more, children }: { userId: string; section: ProfileSection; more: boolean; children: ReactNode }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const title = <Text style={styles.title} accessibilityRole="header">{PROFILE_SECTIONS[section]}</Text>;
  return (
    <View>
      {more ? (
        <Pressable
          onPress={() => router.push({ pathname: '/(app)/perfil/[id]/jogos', params: { id: userId, ver: section } })}
          accessibilityRole="button"
          accessibilityLabel={`Ver tudo em ${PROFILE_SECTIONS[section]}`}
          style={pressedStyle(styles.header)}
        >
          {title}
          <Ionicons name="chevron-forward" size={20} color={colors.zinc400} />
        </Pressable>
      ) : <View style={styles.header}>{title}</View>}
      {children}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  sections: { gap: spacing.xxl, marginTop: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  title: { ...typography.h3, fontSize: 19, color: colors.foreground },
  shelf: { marginHorizontal: -spacing.lg },
  shelfContent: { paddingHorizontal: spacing.lg, gap: spacing.md },
  lists: { gap: spacing.sm },
}));
