import { useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, RefreshControl, ScrollView, Share, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  cycleGameName,
  formatAverageRating,
  formatMonth,
  gameDescriptionPreview,
  genreLabels,
  platformLabel,
  registroLabels,
  type AvatarCrop,
  type GameMugshot,
} from '@clube-do-jogo/domain';
import { gameCoverUrl, mediaUrl } from '@/lib/media';
import { ErrorState, EmptyState, LoadingState } from '@/components/StateViews';
import { Fade } from '@/components/Fade';
import { WithTabBar } from '@/components/TabBar';
import { useLoaderVisible } from '@/hooks/use-loader-visible';
import { useScrollBottomSpace } from '@/hooks/use-scroll-bottom-space';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useApp } from '@/state/app-provider';
import { useGame, useLibrary } from '@/state/queries';
import { useGameMedia, useGameMugshots, useUpdateProfile } from '@/state/profile-queries';
import {
  useGameClubRelations,
  type GameClubRelation,
} from '@/state/diary-queries';
import { useFollowedRegistros, useGameRegistros } from '@/state/registro-queries';
import { ScreenshotsCarousel } from '@/features/media/ScreenshotsCarousel';
import { ImageGalleryModal } from '@/features/media/ImageGalleryModal';
import { MugshotsGrid } from '@/features/media/MugshotsGrid';
import { TrailerModal } from '@/features/media/TrailerModal';
import { youtubeVideoId } from '@/features/media/youtube';
import { AvatarCropEditor, DEFAULT_AVATAR_SELECTION_CROP } from '@/features/profile/AvatarCropEditor';
import { useClubGameAdminAction } from '@/features/admin';
import { getCanonicalGameUrl } from '@/features/media/canonical-url';
import { useGameActions } from '@/features/diary/game-actions-context';
import { GameTiles } from '@/features/diary/GameTiles';
import { RegistroActions } from '@/features/diary/RegistroActions';
import { FollowedRegistroRow, RegistroRow } from '@/features/diary/RegistroRow';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

const DESCRIPTION_EXPAND_THRESHOLD = 220;
const BACKDROP_HEIGHT = 220;

export default function GameDetailScreen() {
  return <WithTabBar><GameDetail /></WithTabBar>;
}

function GameDetail() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const paddingBottom = useScrollBottomSpace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const gameId = String(id);
  const { isAdmin, isDemo, club, clubId, selectClub } = useApp();
  const clubGameAdmin = useClubGameAdminAction();
  const actions = useGameActions();
  const [scale] = useRatingScale();

  const gameQuery = useGame(gameId);
  const mediaQuery = useGameMedia(gameId);
  const libraryQuery = useLibrary();
  const mugshotsQuery = useGameMugshots(gameId);
  const registros = useGameRegistros(gameId);
  const followed = useFollowedRegistros(gameId);
  const relations = useGameClubRelations(gameId);
  const updateProfile = useUpdateProfile();

  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [avatarSource, setAvatarSource] = useState<{ url: string; name: string } | null>(null);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  const game = mediaQuery.data ?? gameQuery.data ?? null;
  const description = gameDescriptionPreview(game?.description, DESCRIPTION_EXPAND_THRESHOLD);
  const ownedPlatformIds = useMemo(
    () => new Set((libraryQuery.data?.platforms ?? []).map(platform => platform.igdb_platform_id)),
    [libraryQuery.data],
  );
  const platforms = useMemo(() => {
    const byLabel = new Map<string, { label: string; owned: boolean; index: number }>();
    (game?.platforms ?? []).forEach((name, index) => {
      const label = platformLabel(name);
      const owned = ownedPlatformIds.has(game?.platform_ids?.[index] ?? -1);
      const seen = byLabel.get(label);
      if (!seen) byLabel.set(label, { label, owned, index });
      else if (owned) seen.owned = true;
    });
    return [...byLabel.values()].sort((a, b) => Number(b.owned) - Number(a.owned) || a.index - b.index);
  }, [game?.platforms, game?.platform_ids, ownedPlatformIds]);

  const detailsPending = mediaQuery.isLoading || registros.isLoading || followed.isLoading || relations.isLoading;
  const detailsLate = useLoaderVisible(detailsPending);
  const [openedId, setOpenedId] = useState<string | null>(null);
  if (openedId !== gameId && !gameQuery.isLoading && (!detailsPending || detailsLate)) setOpenedId(gameId);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(app)/(tabs)/jogos'));
  const overlay = (
    <View style={[styles.overMedia, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
      <Pressable onPress={goBack} style={styles.roundButton} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={6}>
        <Ionicons name="chevron-back" size={22} color="#fff" />
      </Pressable>
    </View>
  );

  if (gameQuery.isLoading || openedId !== gameId) {
    return <View style={[styles.page, { paddingTop: insets.top + 64 }]}>{overlay}<LoadingState label="Carregando jogo…" /></View>;
  }
  if (gameQuery.isError) {
    return (
      <View style={[styles.page, styles.padded, { paddingTop: insets.top + 64 }]}>
        {overlay}
        <ErrorState message={gameQuery.error.message} onRetry={() => gameQuery.refetch()} />
      </View>
    );
  }
  if (!game) {
    return (
      <View style={[styles.page, styles.padded, { paddingTop: insets.top + 64 }]}>
        {overlay}
        <EmptyState icon="alert-circle-outline" title="Jogo não encontrado" description="Esse jogo pode ter sido removido." />
      </View>
    );
  }

  const diaryGame = { id: game.id, title: game.title, image_url: game.image_url, release_year: game.release_year, platforms: game.platforms };
  const videoId = youtubeVideoId(game.trailer_url);
  const thumbnail = videoId && !thumbFailed ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null;
  const galleryImages = Array.from(new Set((game.screenshot_urls ?? []).filter((url): url is string => Boolean(url) && url !== game.image_url)))
    .map(url => mediaUrl(url)!);
  const mugshots = mugshotsQuery.data ?? [];
  const allImages = [...(game.image_url ? [gameCoverUrl(game.image_url)] : []), ...galleryImages, ...mugshots.map(mugshot => mugshot.image_url)];
  const coverOffset = game.image_url ? 1 : 0;
  const genres = genreLabels(game.genres);
  const rating = game.average_rating ? formatAverageRating(Math.min(10, game.average_rating / 10), scale) : null;
  const facts = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean).join(' · ');
  const status = registros.data?.status;
  const statusLook = status ? gameStatusMeta(colors)[status] : null;
  const latest = registros.data?.registros[0];
  const hasInformation = Boolean(game.release_year || game.duration_hours || genres.length || platforms.length);

  async function shareGame() {
    const url = getCanonicalGameUrl(gameId);
    if (!url) return;
    try {
      await Share.share({ message: `${game!.title} — ${url}`, url });
    } catch {
    }
  }

  function openMore() {
    const label = `Definir como jogo do clube${club ? ` · ${club.name}` : ''}`;
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: [label, 'Cancelar'], cancelButtonIndex: 1 }, index => {
        if (index === 0) clubGameAdmin.openFor(game!);
      });
    } else {
      Alert.alert(game!.title, undefined, [
        { text: 'Cancelar', style: 'cancel' },
        { text: label, onPress: () => clubGameAdmin.openFor(game!) },
      ]);
    }
  }

  async function openRelation(relation: GameClubRelation) {
    if (relation.club_id !== clubId) {
      try {
        await selectClub(relation.club_id);
      } catch (error) {
        Alert.alert('Não foi possível abrir o clube', error instanceof Error ? error.message : undefined);
        return;
      }
    }
    if (relation.kind === 'current') router.dismissTo('/(app)/(tabs)/clube');
    else if (relation.kind === 'voting') router.push('/(app)/clube/votacao');
    else router.push({ pathname: '/(app)/clube/ciclos/[month]', params: { month: relation.month } });
  }

  return (
    <View style={styles.page}>
      <ScrollView
        scrollsChildToFocus={false}
        contentContainerStyle={{ paddingBottom }}
        refreshControl={<RefreshControl refreshing={gameQuery.isRefetching} onRefresh={() => { void gameQuery.refetch(); void registros.refetch(); }} tintColor={colors.violet400} progressViewOffset={insets.top} />}
      >
        <View style={styles.backdrop}>
          {thumbnail ? (
            <Pressable onPress={() => setTrailerOpen(true)} accessibilityRole="button" accessibilityLabel={`Assistir trailer de ${game.title}`} style={styles.fill}>
              <Image source={{ uri: thumbnail }} style={styles.fill} contentFit="cover" onError={() => setThumbFailed(true)} />
              <View style={styles.trailerPill}>
                <Ionicons name="play" size={14} color="#fff" />
                <Text style={styles.trailerLabel}>Trailer</Text>
              </View>
            </Pressable>
          ) : game.image_url ? (
            <Image source={{ uri: gameCoverUrl(game.image_url) }} style={[styles.fill, styles.blurred]} contentFit="cover" blurRadius={24} />
          ) : null}
          <Fade color={colors.background} height={BACKDROP_HEIGHT * 0.7} />
        </View>

        <View style={styles.headerRow}>
          <Pressable
            onPress={game.image_url ? () => setGalleryIndex(0) : undefined}
            disabled={!game.image_url}
            accessibilityRole={game.image_url ? 'button' : 'image'}
            accessibilityLabel={`Capa de ${game.title}`}
            style={styles.coverWrap}
          >
            <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.cover} contentFit="cover" />
          </Pressable>
          <View style={styles.titleBlock}>
            <Text style={styles.title} accessibilityRole="header">{game.title}</Text>
            {facts || rating !== null ? (
              <View style={styles.factsRow}>
                {facts ? <Text style={styles.facts}>{facts}</Text> : null}
                {rating !== null ? (
                  <View style={styles.ratingFact} accessibilityLabel={`Nota da crítica: ${rating} de ${scale}`}>
                    <Ionicons name="star" size={12} color={colors.amber400} />
                    <Text style={styles.facts}>{rating}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            <View style={styles.statusRow}>
              {statusLook ? (
                <>
                  <Ionicons name={statusLook.icon} size={15} color={statusLook.color} />
                  <Text style={styles.status}>{statusLook.label}</Text>
                </>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.content}>
          <View style={styles.actions}>
            <RegistroActions game={diaryGame} />
            <GameTiles game={diaryGame} />
          </View>

          {latest ? (
            <View style={styles.section}>
              <Pressable
                onPress={() => router.push({ pathname: '/(app)/jogos/[id]/registros', params: { id: gameId } })}
                accessibilityRole="link"
                accessibilityLabel={`${registroLabels.section}. ${registroLabels.all}`}
                style={pressedStyle(styles.sectionLink)}
              >
                <Text style={styles.sectionTitle}>{registroLabels.section}</Text>
                <Text style={styles.moreLabel}>{registroLabels.all}</Text>
              </Pressable>
              <View style={styles.card}>
                <RegistroRow registro={latest} onPress={() => actions.edit(diaryGame, latest)} />
              </View>
            </View>
          ) : null}

          {followed.data?.length ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{registroLabels.followed}</Text>
              <View style={styles.card}>
                {followed.data.map((item, index) => (
                  <FollowedRegistroRow
                    key={item.registro.id}
                    followed={item}
                    separated={index > 0}
                    onPress={() => router.push({ pathname: '/(app)/perfil/[id]', params: { id: item.user.id } })}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View>
            <Text style={styles.description} numberOfLines={descriptionExpanded ? undefined : 4}>
              {description.text}
            </Text>
            {description.hasMore ? (
              <Pressable onPress={() => setDescriptionExpanded(value => !value)} accessibilityRole="button" hitSlop={8} style={styles.more}>
                <Text style={styles.moreLabel}>{descriptionExpanded ? 'menos' : 'mais'}</Text>
              </Pressable>
            ) : null}
          </View>

          {galleryImages.length ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Galeria</Text>
              <ScreenshotsCarousel
                title={game.title}
                images={galleryImages}
                updatingAvatarUrl={updateProfile.isPending ? avatarSource?.url : null}
                onOpen={index => setGalleryIndex(coverOffset + index)}
                onChooseAvatar={url => setAvatarSource({ url, name: game.title })}
              />
            </View>
          ) : null}

          {hasInformation ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Informações</Text>
              <View style={[styles.card, styles.facts2]}>
                {game.release_year ? <Fact label="Lançamento" value={String(game.release_year)} /> : null}
                {game.duration_hours ? <Fact label="Duração" value={`cerca de ${game.duration_hours} h`} /> : null}
                {genres.length ? <Fact label={genres.length === 1 ? 'Gênero' : 'Gêneros'} value={genres.join(', ')} wide /> : null}
                {platforms.length ? (
                  <View style={styles.factWide}>
                    <Text style={styles.factLabel}>Plataformas</Text>
                    <View style={styles.tags}>
                      {platforms.map(platform => (
                        <View key={platform.label} style={[styles.tag, platform.owned && styles.tagOwned]}>
                          {platform.owned ? <Ionicons name="checkmark-circle" size={13} color={colors.emerald400} accessibilityLabel="Você tem" /> : null}
                          <Text style={[styles.tagText, platform.owned && styles.tagTextOwned]}>{platform.label}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {!isDemo && (mugshotsQuery.isLoading || mugshots.length || mugshotsQuery.error) ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Personagens</Text>
              {mugshotsQuery.error ? (
                <ErrorState message={mugshotsQuery.error.message} onRetry={() => void mugshotsQuery.refetch()} />
              ) : (
                <MugshotsGrid
                  mugshots={mugshots}
                  isLoading={mugshotsQuery.isLoading}
                  updatingAvatarUrl={updateProfile.isPending ? avatarSource?.url : null}
                  title={game.title}
                  onOpen={index => setGalleryIndex(coverOffset + galleryImages.length + index)}
                  onChooseAvatar={(mugshot: GameMugshot) => setAvatarSource({ url: mugshot.image_url, name: mugshot.name })}
                />
              )}
            </View>
          ) : null}

          {relations.data?.length ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Nos seus clubes</Text>
              <View style={styles.card}>
                {relations.data.map((relation, index) => (
                  <SummaryRow
                    key={`${relation.kind}:${relation.club_id}:${relation.month}`}
                    icon={relation.kind === 'current' ? 'ribbon-outline' : relation.kind === 'voting' ? 'checkmark-circle-outline' : 'time-outline'}
                    label={relationTitle(relation)}
                    detail={relationDetail(relation)}
                    onPress={() => void openRelation(relation)}
                    separated={index > 0}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.overMedia, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
        <Pressable onPress={goBack} style={styles.roundButton} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </Pressable>
        <View style={styles.overMediaRight}>
          <Pressable onPress={() => void shareGame()} style={styles.roundButton} accessibilityRole="button" accessibilityLabel="Compartilhar jogo" hitSlop={6}>
            <Ionicons name="share-outline" size={20} color="#fff" />
          </Pressable>
          {isAdmin && !isDemo ? (
            <Pressable onPress={openMore} style={styles.roundButton} accessibilityRole="button" accessibilityLabel="Mais ações" hitSlop={6}>
              <Ionicons name="ellipsis-horizontal" size={20} color="#fff" />
            </Pressable>
          ) : null}
        </View>
      </View>

      {galleryIndex !== null ? (
        <ImageGalleryModal
          visible
          title={game.title}
          images={allImages}
          activeIndex={galleryIndex}
          onActiveIndexChange={setGalleryIndex}
          onClose={() => setGalleryIndex(null)}
        />
      ) : null}
      <TrailerModal visible={trailerOpen} url={game.trailer_url} title={game.title} onClose={() => setTrailerOpen(false)} />
      {avatarSource ? (
        <AvatarCropEditor
          key={avatarSource.url}
          visible
          imageUrl={avatarSource.url}
          name={avatarSource.name}
          crop={DEFAULT_AVATAR_SELECTION_CROP}
          saving={updateProfile.isPending}
          onClose={() => setAvatarSource(null)}
          onSave={(crop: AvatarCrop) => updateProfile.mutate({ avatar_url: avatarSource.url, avatar_crop: crop }, { onSuccess: () => setAvatarSource(null) })}
        />
      ) : null}
      {clubGameAdmin.sheet}
    </View>
  );
}

function relationTitle(relation: GameClubRelation) {
  if (relation.kind === 'current') return `${cycleGameName(relation)} · ${relation.club_name}`;
  if (relation.kind === 'voting') return `Na votação · ${relation.club_name}`;
  return `Jogo de um ciclo passado · ${relation.club_name}`;
}

function relationDetail(relation: GameClubRelation) {
  if (relation.kind === 'voting') {
    const count = relation.would_play ?? 0;
    return count ? `${count} ${count === 1 ? 'jogaria' : 'jogariam'}` : undefined;
  }
  return formatMonth(relation.month);
}

function SummaryRow({ icon, label, detail, onPress, separated }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  detail?: string;
  onPress: () => void;
  separated?: boolean;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.summaryRow, separated && styles.separated, pressed && styles.pressedRow]}
    >
      <Ionicons name={icon} size={18} color={colors.zinc400} />
      <View style={styles.summaryText}>
        <Text style={styles.summaryLabel} numberOfLines={1}>{label}</Text>
        {detail ? <Text style={styles.summaryDetail} numberOfLines={1}>{detail}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
    </Pressable>
  );
}

function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  const styles = useStyles();
  return (
    <View style={wide ? styles.factWide : styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  page: { flex: 1, backgroundColor: colors.background },
  padded: { paddingHorizontal: spacing.lg },
  fill: { ...({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const) },
  blurred: { opacity: 0.75 },
  backdrop: { height: BACKDROP_HEIGHT, backgroundColor: colors.surface, overflow: 'hidden' },
  trailerPill: {
    position: 'absolute', left: spacing.lg, top: 96, flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: spacing.md, height: 34, borderRadius: radii.full, backgroundColor: 'rgba(0,0,0,0.55)',
  },
  trailerLabel: { color: '#fff', fontSize: 13, fontWeight: '800' },
  overMedia: { position: 'absolute', left: spacing.lg, right: spacing.lg, flexDirection: 'row', justifyContent: 'space-between' },
  overMediaRight: { flexDirection: 'row', gap: spacing.sm },
  roundButton: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg, paddingHorizontal: spacing.lg, marginTop: -72 },
  coverWrap: { width: 104, borderRadius: radii.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: colors.zinc900 },
  cover: { width: '100%', aspectRatio: 2 / 3 },
  titleBlock: { flex: 1, minWidth: 0, paddingBottom: 2 },
  title: { ...typography.h2, fontSize: 22, color: colors.foreground },
  factsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: 4 },
  facts: { fontSize: 14, color: colors.zinc400, fontVariant: ['tabular-nums'] },
  ratingFact: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statusRow: { height: 20, flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  status: { fontSize: 14, fontWeight: '600', color: colors.zinc300 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.lg },
  actions: { gap: spacing.sm },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, overflow: 'hidden' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 50, paddingHorizontal: spacing.md },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  pressedRow: { backgroundColor: colors.surfaceSoft },
  summaryText: { flex: 1, minWidth: 0 },
  summaryLabel: { fontSize: 15, color: colors.foreground, fontWeight: '600' },
  summaryDetail: { fontSize: 12, color: colors.zinc500, marginTop: 1 },
  description: { fontSize: 15, lineHeight: 22, color: colors.zinc300 },
  more: { alignSelf: 'flex-start', marginTop: 2 },
  moreLabel: { fontSize: 14, fontWeight: '700', color: colors.violet300 },
  section: { gap: spacing.sm },
  sectionLink: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { ...typography.h3, color: colors.foreground },
  facts2: { flexDirection: 'row', flexWrap: 'wrap', padding: spacing.md, rowGap: spacing.md },
  fact: { width: '50%', gap: 2 },
  factWide: { width: '100%', gap: 4 },
  factLabel: { fontSize: 12, color: colors.zinc500 },
  factValue: { fontSize: 14, color: colors.foreground },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.full, backgroundColor: colors.surfaceDeep },
  tagOwned: { backgroundColor: 'rgba(52,211,153,0.14)' },
  tagText: { fontSize: 12, fontWeight: '600', color: colors.zinc300 },
  tagTextOwned: { color: colors.emerald300 },
}));
