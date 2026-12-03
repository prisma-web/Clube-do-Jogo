import { useState, type ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  PROFILE_SHELF_PREVIEW,
  parseDay,
  profileDiaryNumbers,
  profileTabs,
  ratingDistribution,
  type Game,
  type ProfileTab,
  type ProfileWithGames,
} from '@clube-do-jogo/domain';
import { CountColumns } from '@/components/CountColumns';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { SegmentedTabs, SwipePanels } from '@/components/SwipeTabs';
import { BadgeShelf } from '@/features/badges/ClubBadges';
import { GamePoster } from '@/features/diary/GamePoster';
import { ListCard } from '@/features/diary/ListCard';
import { Stars } from '@/features/diary/Stars';
import { gameCoverUrl } from '@/lib/media';
import { useApp } from '@/state/app-provider';
import { useClubBadges } from '@/state/badge-queries';
import { useDiaryLogs, useLists, useProfileStats } from '@/state/diary-queries';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

type Library = Pick<ProfileWithGames, 'backlog' | 'completed' | 'platforms'>;

const CHROME_HEIGHT = 220;
const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

export function ProfileTabs({ userId, own, library, onEditPlatforms }: {
  userId: string;
  own: boolean;
  library: Library;
  onEditPlatforms?: () => void;
}) {
  const styles = useStyles();
  const { height } = useWindowDimensions();
  const { isDemo } = useApp();
  const stats = useProfileStats(userId);
  const lists = useLists(userId);
  const badges = useClubBadges();
  const [value, setValue] = useState<ProfileTab>('diario');
  const panel = { minHeight: Math.max(0, height - CHROME_HEIGHT) };

  if (stats.isLoading || (!own && (lists.isLoading || badges.isLoading))) return <View style={panel} />;
  const tabs = profileTabs({
    own,
    diary: !isDemo && stats.data?.visible !== false,
    games: Boolean(library.backlog.length || library.completed.length || library.platforms.length || badges.data?.[userId]?.length),
    lists: Boolean(lists.data?.length),
  });
  const values = tabs.map(tab => tab.value);
  const active = values.includes(value) ? value : values[0];
  if (!active) return null;

  const content = (tab: ProfileTab) =>
    tab === 'diario' ? (
      <Diary userId={userId} own={own} />
    ) : tab === 'jogos' ? (
      <Games userId={userId} own={own} library={library} onEditPlatforms={onEditPlatforms} />
    ) : (
      <Lists userId={userId} />
    );

  if (tabs.length < 2) return <View style={styles.panels}>{content(active)}</View>;
  return (
    <>
      <SegmentedTabs options={tabs} value={active} onChange={setValue} accessibilityLabel="Seções do perfil" style={styles.bar} />
      <SwipePanels tabs={values} value={active} onChange={setValue} style={[styles.panels, panel]}>{content}</SwipePanels>
    </>
  );
}

function Section({ title, count, action, children }: { title: string; count?: number; action?: { label: string; onPress: () => void } | null; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} numberOfLines={1} accessibilityRole="header">
          {title}
          {count ? <Text style={styles.sectionCount}> {count.toLocaleString('pt-BR')}</Text> : null}
        </Text>
        {action ? (
          <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={12} style={pressedStyle(styles.action)}>
            <Text style={styles.actionLabel}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Diary({ userId, own }: { userId: string; own: boolean }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const stats = useProfileStats(userId);
  const logs = useDiaryLogs(userId);
  const numbers = stats.data?.visible ? stats.data : null;
  const recent = logs.data?.pages[0]?.entries.slice(0, 8) ?? [];
  const totals = numbers ? profileDiaryNumbers(numbers, new Date().getFullYear()) : [];

  if (logs.isLoading) return <LoadingState label="Carregando diário…" />;
  if (logs.isError) return <ErrorState message={logs.error.message} onRetry={() => void logs.refetch()} />;
  if (!recent.length) {
    return (
      <EmptyState
        icon="book-outline"
        title={own ? 'Seu diário está vazio' : 'Nenhum registro por aqui'}
        description={own ? 'Toque em Registrar na ficha de um jogo.' : undefined}
      />
    );
  }
  return (
    <View style={styles.sections}>
      <Section title="Diário recente" action={own ? { label: 'Ver tudo', onPress: () => router.navigate('/(app)/(tabs)/diario') } : null}>
        {totals.length ? <CountColumns counts={totals} accessibilityLabel="Números do diário" /> : null}
        <View style={styles.card}>
          {recent.map((entry, index) => (
            <Pressable
              key={entry.id}
              onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: entry.game.id } })}
              accessibilityRole="button"
              style={pressedStyle(styles.row, index > 0 && styles.separated)}
            >
              <Image source={{ uri: gameCoverUrl(entry.game.image_url) }} style={styles.thumb} contentFit="cover" />
              <View style={styles.text}>
                <Text style={styles.title} numberOfLines={1}>{entry.game.title}</Text>
                <View style={styles.marks}>
                  <Stars rating={entry.rating} size={11} />
                  {entry.liked ? <Ionicons name="heart" size={11} color={colors.pink400} /> : null}
                </View>
              </View>
              <Text style={styles.when}>{dayFormat.format(parseDay(entry.played_on)).replace('.', '')}</Text>
            </Pressable>
          ))}
        </View>
      </Section>
      {numbers?.average_rating ? (
        <Section title="Notas">
          <Ratings counts={ratingDistribution(numbers.rating_distribution)} average={numbers.average_rating / 2} />
        </Section>
      ) : null}
    </View>
  );
}

function Ratings({ counts, average }: { counts: number[]; average: number }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const max = Math.max(1, ...counts);
  return (
    <View style={[styles.card, styles.ratings]}>
      <View style={styles.average}>
        <Ionicons name="star" size={18} color={colors.amber400} />
        <Text style={styles.averageValue}>{average.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</Text>
      </View>
      <View
        style={styles.bars}
        accessible
        accessibilityLabel={`Distribuição das notas: ${counts.map((count, index) => `${(index + 1) / 2} estrelas, ${count}`).join('; ')}`}
      >
        {counts.map((count, index) => (
          <View key={index} style={[styles.rating, { height: 4 + (count / max) * 52 }, !count && styles.ratingEmpty]} />
        ))}
      </View>
    </View>
  );
}

function Games({ userId, own, library, onEditPlatforms }: { userId: string; own: boolean; library: Library; onEditPlatforms?: () => void }) {
  const styles = useStyles();
  const { backlog, completed, platforms } = library;
  return (
    <View style={styles.sections}>
      {own && !backlog.length && !completed.length ? (
        <EmptyState icon="library-outline" title="Nenhum jogo na biblioteca" description="Explore o catálogo e adicione o primeiro." />
      ) : null}
      <Shelf title="Biblioteca" games={backlog} />
      <Shelf title="Finalizados" games={completed} />
      {platforms.length || onEditPlatforms ? (
        <Section title="Consoles" count={platforms.length} action={onEditPlatforms ? { label: platforms.length ? 'Editar' : 'Adicionar', onPress: onEditPlatforms } : null}>
          {platforms.length ? <Text style={styles.platforms}>{platforms.map(platform => platform.name).join(', ')}</Text> : null}
        </Section>
      ) : null}
      <BadgeShelf userId={userId} own={own} />
    </View>
  );
}

function Shelf({ title, games }: { title: string; games: readonly Game[] }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  if (!games.length) return null;
  const size = Math.floor((width - spacing.lg * 2 - spacing.sm * 2) / 3);
  return (
    <Section
      title={title}
      count={games.length}
      action={games.length > PROFILE_SHELF_PREVIEW ? { label: open ? 'Ver menos' : 'Ver todos', onPress: () => setOpen(!open) } : null}
    >
      <View style={styles.grid}>
        {(open ? games : games.slice(0, PROFILE_SHELF_PREVIEW)).map(game => (
          <GamePoster key={game.id} game={game} caption style={{ width: size }} />
        ))}
      </View>
    </Section>
  );
}

function Lists({ userId }: { userId: string }) {
  const styles = useStyles();
  const lists = useLists(userId);
  if (lists.isLoading) return <LoadingState label="Carregando listas…" />;
  if (lists.isError) return <ErrorState message={lists.error.message} onRetry={() => void lists.refetch()} />;
  if (!lists.data?.length) return <EmptyState icon="list-outline" title="Nenhuma lista ainda" description="Crie uma pelo botão de lista na ficha de um jogo." />;
  return <View style={styles.lists}>{lists.data.map(list => <ListCard key={list.id} list={list} />)}</View>;
}

const useStyles = themedStyles(colors => ({
  bar: { marginTop: spacing.xl },
  panels: { marginTop: spacing.lg },
  sections: { gap: spacing.xl },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 28 },
  sectionTitle: { ...typography.h3, flexShrink: 1, fontSize: 18, color: colors.foreground },
  sectionCount: { fontWeight: '400', color: colors.zinc400, fontVariant: ['tabular-nums'] },
  action: { justifyContent: 'center' },
  actionLabel: { fontSize: 14, fontWeight: '700', color: colors.violet300 },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  thumb: { width: 36, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 12 },
  when: { fontSize: 12, color: colors.zinc400 },
  ratings: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md },
  average: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  averageValue: { fontSize: 22, fontWeight: '800', color: colors.foreground, fontVariant: ['tabular-nums'] },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 56 },
  rating: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.violet400 },
  ratingEmpty: { backgroundColor: colors.hairline },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, rowGap: spacing.md },
  platforms: { fontSize: 15, lineHeight: 21, color: colors.zinc300 },
  lists: { gap: spacing.sm },
}));
