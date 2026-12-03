import { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  DIARY_VISIBILITY_LABELS,
  GAME_STATUSES,
  LOG_CRITERIA,
  LOG_PLATFORM_MAX_LENGTH,
  LOG_REVIEW_MAX_LENGTH,
  cleanLogCriteria,
  formatStarsNumber,
  logCriteriaAverage,
  logPlatformChoices,
  parseDay,
  shiftPlayedDay,
  suggestedLogStatus,
  todayISO,
  type DiaryVisibility,
  type GameLog,
  type GameStatus,
  type RatingDetails,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Button } from '@/components/Button';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { useDeleteLog, useDiaryVisibility, useGameDiary, useSaveLog, type DiaryGame } from '@/state/diary-queries';
import { StarRatingInput } from './Stars';
import { gameStatusMeta } from './status-meta';

const KEEP = 'keep' as const;
const VISIBILITIES: DiaryVisibility[] = ['public', 'followers', 'private'];
const dayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });

function dayLabel(value: string) {
  const today = todayISO();
  if (value === today) return 'Hoje';
  if (value === shiftPlayedDay(today, -1)) return 'Ontem';
  return dayFormat.format(parseDay(value));
}

export function LogGameSheet({ visible, game, entry, formKey, onClose, onSaved }: {
  visible: boolean;
  game: DiaryGame | null;
  formKey?: number;
  entry?: GameLog | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  return (
    <Sheet visible={visible && Boolean(game)} title={entry ? 'Editar registro' : 'Registrar'} onClose={onClose} dirty={dirty}>
      {game ? (
        <LogForm
          key={`${game.id}:${entry?.id ?? 'new'}:${formKey ?? 0}`}
          game={game}
          entry={entry}
          onDirtyChange={setDirty}
          onDone={() => { onSaved?.(); onClose(); }}
        />
      ) : null}
    </Sheet>
  );
}

function LogForm({ game, entry, onDirtyChange, onDone }: {
  game: DiaryGame;
  entry?: GameLog | null;
  onDirtyChange: (dirty: boolean) => void;
  onDone: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const statusMeta = gameStatusMeta(colors);
  const mine = useGameDiary(game.id);
  const preferred = useDiaryVisibility();
  const save = useSaveLog();
  const remove = useDeleteLog();

  const [playedOn, setPlayedOn] = useState(entry?.played_on || todayISO());
  const [statusChoice, setStatusChoice] = useState<GameStatus | typeof KEEP | null>(entry ? entry.status_after || KEEP : null);
  const [visibilityChoice, setVisibilityChoice] = useState<DiaryVisibility | null>(entry?.visibility ?? null);
  const [rating, setRating] = useState<number | null>(entry?.rating ?? null);
  const [details, setDetails] = useState<RatingDetails>(entry?.rating_details ?? {});
  const [criteriaOpen, setCriteriaOpen] = useState(Boolean(cleanLogCriteria(entry?.rating_details)));
  const [liked, setLiked] = useState(entry?.liked ?? false);
  const [review, setReview] = useState(entry?.review || '');
  const [spoiler, setSpoiler] = useState(entry?.spoiler ?? false);
  const [platform, setPlatform] = useState(entry?.platform || '');
  const [replay, setReplay] = useState(entry?.replay ?? false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const snapshot = JSON.stringify([playedOn, statusChoice, visibilityChoice, rating, details, liked, review, spoiler, platform, replay]);
  const [initialSnapshot] = useState(snapshot);
  const dirty = snapshot !== initialSnapshot && !save.isPending;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const status = statusChoice ?? suggestedLogStatus(mine.data?.status);
  const visibility = visibilityChoice ?? preferred.data ?? 'followers';
  const sessions = (mine.data?.logs || []).filter(log => log.id !== entry?.id).length;
  const average = logCriteriaAverage(details);
  const rated = Object.keys(cleanLogCriteria(details) || {}).length;
  const { options: platformOptions, custom: savedCustom } = useMemo(
    () => logPlatformChoices({ gamePlatforms: game.platforms, current: entry?.platform }),
    [game.platforms, entry?.platform],
  );
  const [customOpen, setCustomOpen] = useState(Boolean(savedCustom));
  const isOption = platformOptions.includes(platform.trim());
  const showCustom = customOpen || (Boolean(platform.trim()) && !isOption);
  const busy = save.isPending || remove.isPending;
  const today = todayISO();

  function submit() {
    const text = review.trim();
    save.mutate(
      {
        ...(entry ? { kind: 'edit' as const, entry } : { kind: 'create' as const, game }),
        input: {
          played_on: playedOn,
          status_after: status === KEEP ? null : status,
          rating,
          rating_details: cleanLogCriteria(details),
          liked,
          review: text || null,
          spoiler: Boolean(text) && spoiler,
          platform: platform.trim() || null,
          replay,
          visibility,
        },
      },
      { onSuccess: onDone },
    );
  }

  return (
    <SheetScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <View style={styles.gameRow}>
        <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.thumb} contentFit="cover" />
        <View style={styles.gameText}>
          <Text style={styles.gameTitle} numberOfLines={2}>{game.title}</Text>
          {game.release_year || sessions ? (
            <Text style={styles.gameMeta}>{[game.release_year, sessions ? `${sessions}× no diário` : null].filter(Boolean).join(' · ')}</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardLabel}>Nota</Text>
          <Pressable
            onPress={() => setLiked(value => !value)}
            accessibilityRole="switch"
            accessibilityState={{ checked: liked }}
            accessibilityLabel="Curti"
            style={[styles.likeButton, liked && styles.likeButtonOn]}
          >
            <Ionicons name={liked ? 'heart' : 'heart-outline'} size={16} color={liked ? colors.pink400 : colors.zinc400} />
            <Text style={[styles.likeLabel, liked && styles.likeLabelOn]}>{liked ? 'Curti' : 'Curtir'}</Text>
          </Pressable>
        </View>
        <StarRatingInput value={rating} onChange={setRating} />
        <Pressable
          onPress={() => setCriteriaOpen(open => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: criteriaOpen }}
          style={styles.disclosure}
        >
          <Text style={styles.disclosureLabel}>Notas por critério</Text>
          <Text style={styles.disclosureMeta}>{rated ? `${rated} de ${LOG_CRITERIA.length}` : 'Opcional'}</Text>
          <Ionicons name={criteriaOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.zinc500} />
        </Pressable>
        {criteriaOpen ? (
          <View style={styles.criteria}>
            {LOG_CRITERIA.map(({ key, label }) => (
              <View key={key} style={styles.criterionRow}>
                <Text style={styles.criterionLabel}>{label}</Text>
                <StarRatingInput
                  size={20}
                  label={label}
                  value={details[key] ?? null}
                  onChange={next => setDetails(current => ({ ...current, [key]: next ?? undefined }))}
                />
              </View>
            ))}
            {average && average !== rating ? (
              <Pressable onPress={() => setRating(average)} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.useAverage}>Média {formatStarsNumber(average)} · Usar como nota</Text>
              </Pressable>
            ) : (
              <Text style={styles.hint}>Cada critério é opcional. A nota geral continua sendo a sua.</Text>
            )}
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Status depois</Text>
        <View style={styles.chips}>
          {entry ? (
            <StatusChip label="Não alterar" selected={status === KEEP} onPress={() => setStatusChoice(KEEP)} />
          ) : null}
          {GAME_STATUSES.map(value => (
            <StatusChip
              key={value}
              label={statusMeta[value].label}
              icon={statusMeta[value].icon}
              tint={statusMeta[value].color}
              selected={status === value}
              onPress={() => setStatusChoice(value)}
            />
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardLabel}>Jogado em</Text>
          <View style={styles.dayStepper}>
            <Pressable onPress={() => setPlayedOn(day => shiftPlayedDay(day, -1))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dia anterior">
              <Ionicons name="chevron-back" size={20} color={colors.violet300} />
            </Pressable>
            <Text style={styles.dayValue} accessibilityLiveRegion="polite">{dayLabel(playedOn)}</Text>
            <Pressable
              onPress={() => setPlayedOn(day => shiftPlayedDay(day, 1))}
              disabled={playedOn >= today}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Dia seguinte"
              accessibilityState={{ disabled: playedOn >= today }}
            >
              <Ionicons name="chevron-forward" size={20} color={playedOn >= today ? colors.zinc700 : colors.violet300} />
            </Pressable>
          </View>
        </View>
        <View style={[styles.rowBetween, styles.separated]}>
          <Text style={styles.cardLabel}>Rejogando</Text>
          <Switch value={replay} onValueChange={setReplay} accessibilityLabel="Rejogando" trackColor={{ true: colors.violet500 }} />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Resenha</Text>
        <TextInput
          value={review}
          onChangeText={setReview}
          placeholder="O que achou?"
          placeholderTextColor={colors.zinc600}
          multiline
          maxLength={LOG_REVIEW_MAX_LENGTH}
          style={styles.review}
          accessibilityLabel="Resenha"
        />
        <View style={styles.rowBetween}>
          <Text style={[styles.hint, !review.trim() && styles.disabledText]}>Contém spoilers</Text>
          <Switch
            value={spoiler && Boolean(review.trim())}
            onValueChange={setSpoiler}
            disabled={!review.trim()}
            accessibilityLabel="A resenha contém spoilers"
            trackColor={{ true: colors.violet500 }}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Plataforma</Text>
        <View style={styles.chips}>
          {platformOptions.map(option => (
            <StatusChip
              key={option}
              label={option}
              selected={!showCustom && platform.trim() === option}
              onPress={() => {
                setCustomOpen(false);
                setPlatform(current => (current.trim() === option ? '' : option));
              }}
            />
          ))}
          <StatusChip
            label="Outro…"
            selected={showCustom}
            onPress={() => {
              if (showCustom) {
                setCustomOpen(false);
                if (!isOption) setPlatform('');
              } else {
                setCustomOpen(true);
                setPlatform('');
              }
            }}
          />
        </View>
        {showCustom ? (
          <TextInput
            value={platform}
            onChangeText={setPlatform}
            placeholder="Escreva a plataforma"
            placeholderTextColor={colors.zinc600}
            style={styles.input}
            accessibilityLabel="Qual plataforma?"
            maxLength={LOG_PLATFORM_MAX_LENGTH}
          />
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Quem vê</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {VISIBILITIES.map(value => (
            <Pressable
              key={value}
              onPress={() => setVisibilityChoice(value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: visibility === value }}
              style={[styles.segment, visibility === value && styles.segmentOn]}
            >
              <Text style={[styles.segmentLabel, visibility === value && styles.segmentLabelOn]}>{DIARY_VISIBILITY_LABELS[value]}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {save.error || remove.error ? (
        <Text style={styles.error} accessibilityRole="alert">{(save.error || remove.error)!.message}</Text>
      ) : null}

      <Button label={entry ? 'Salvar' : 'Registrar'} onPress={submit} loading={save.isPending} disabled={busy} />
      {entry ? (
        confirmDelete ? (
          <View style={styles.confirmRow}>
            <Button label="Cancelar" variant="secondary" onPress={() => setConfirmDelete(false)} style={styles.flex} />
            <Button
              label="Excluir registro"
              variant="danger"
              loading={remove.isPending}
              disabled={busy}
              onPress={() => remove.mutate({ id: entry.id }, { onSuccess: onDone })}
              style={styles.flex}
            />
          </View>
        ) : (
          <Button label="Excluir registro" variant="ghost" onPress={() => setConfirmDelete(true)} disabled={busy} />
        )
      ) : null}
    </SheetScrollView>
  );
}

function StatusChip({ label, icon, tint, selected, onPress }: {
  label: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  tint?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[styles.chip, selected && styles.chipOn]}
    >
      {icon ? <Ionicons name={icon} size={14} color={selected ? colors.violet300 : tint || colors.zinc400} /> : null}
      <Text style={[styles.chipLabel, selected && styles.chipLabelOn]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  body: { padding: spacing.lg, gap: spacing.md },
  flex: { flex: 1 },
  gameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 44, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  gameText: { flex: 1, minWidth: 0 },
  gameTitle: { ...typography.h3, color: colors.foreground },
  gameMeta: { ...typography.small, color: colors.zinc500, marginTop: 2 },
  card: { borderRadius: radii.xl, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline, padding: spacing.md, gap: spacing.sm },
  cardLabel: { fontSize: 13, fontWeight: '700', color: colors.zinc400 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 36 },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: spacing.sm },
  likeButton: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: spacing.md, borderRadius: radii.full, backgroundColor: colors.surfaceDeep },
  likeButtonOn: { backgroundColor: 'rgba(244,114,182,0.16)' },
  likeLabel: { fontSize: 13, fontWeight: '700', color: colors.zinc400 },
  likeLabelOn: { color: colors.foreground },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40, borderTopWidth: 1, borderTopColor: colors.hairline, marginTop: spacing.xs },
  disclosureLabel: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.zinc300 },
  disclosureMeta: { fontSize: 12, color: colors.zinc500 },
  criteria: { gap: 2 },
  criterionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  criterionLabel: { fontSize: 13, color: colors.zinc300, flexShrink: 1 },
  useAverage: { fontSize: 13, fontWeight: '700', color: colors.violet300, paddingVertical: spacing.xs },
  hint: { fontSize: 12, color: colors.zinc500 },
  disabledText: { color: colors.zinc700 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter },
  chipOn: { borderColor: colors.violet400, backgroundColor: colors.selected },
  chipLabel: { fontSize: 13, fontWeight: '600', color: colors.zinc400 },
  chipLabelOn: { color: colors.violet300, fontWeight: '800' },
  dayStepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dayValue: { minWidth: 96, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.foreground },
  review: { minHeight: 88, maxHeight: 200, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, color: colors.foreground, padding: spacing.md, textAlignVertical: 'top', fontSize: 14 },
  input: { height: 44, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, color: colors.foreground, paddingHorizontal: spacing.md, fontSize: 14 },
  segmented: { flexDirection: 'row', borderRadius: radii.full, backgroundColor: colors.surfaceDeep, padding: 3 },
  segment: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full },
  segmentOn: { backgroundColor: colors.selected },
  segmentLabel: { fontSize: 13, fontWeight: '600', color: colors.zinc400 },
  segmentLabelOn: { color: colors.foreground, fontWeight: '800' },
  error: { color: colors.red300, fontSize: 13, fontWeight: '600' },
  confirmRow: { flexDirection: 'row', gap: spacing.sm },
}));
