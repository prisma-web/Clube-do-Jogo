import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DIARY_VISIBILITY_LABELS,
  GAME_STATUS_LABELS,
  LOG_CRITERIA,
  LOG_PLATFORM_MAX_LENGTH,
  LOG_REVIEW_MAX_LENGTH,
  choosesResult,
  cleanLogCriteria,
  formatShortDate,
  isOpenRegistro,
  logCriteriaAverage,
  logPlatformChoices,
  notesOfRegistro,
  registroLabels,
  startLostNotice,
  todayISO,
  type DiaryVisibility,
  type GameLog,
  type RegistroForm,
} from '@clube-do-jogo/domain';
import { Chip } from '@/components/Chip';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { GameCoverImage } from '@/components/GameCoverImage';
import { useGameIsOnScreen } from '@/components/game-link';
import { useIsFavorite, type DiaryGame } from '@/state/diary-queries';
import { useNotes } from '@/state/discussion-queries';
import { useGameRegistros } from '@/state/registro-queries';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { DateField } from './DateField';
import { RatingInput, Stars } from './Rating';
import { dateText } from './registro-core';

const VISIBILITIES = Object.keys(DIARY_VISIBILITY_LABELS) as DiaryVisibility[];
const RESULTS = ['finished', 'completed'] as const;

type Field = 'start' | 'end' | 'platform' | 'criteria' | 'visibility' | 'notes';

export interface RegistroDraft {
  game: DiaryGame;
  title: string;
  form: RegistroForm;
  closing: boolean;
}

export function RegistroSheet({ visible, draft, onSave, onRemove, onClose }: {
  visible: boolean;
  draft: RegistroDraft;
  onSave: (game: DiaryGame, form: RegistroForm, favorite: boolean | null) => Promise<void>;
  onRemove: (game: DiaryGame, registro: GameLog) => void;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { game, closing } = draft;
  const [form, setForm] = useState(draft.form);
  const [opened, setOpened] = useState<readonly Field[]>(closing ? ['end'] : []);
  const [favoriteChoice, setFavoriteChoice] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => todayISO());
  const saved = useGameRegistros(game.id).data;
  const savedFavorite = useIsFavorite(game.id).data ?? false;
  const gameOnScreen = useGameIsOnScreen(game.id);

  const field = (name: Field) => ({
    open: opened.includes(name),
    onToggle: () => setOpened(current => (current.includes(name) ? current.filter(item => item !== name) : [...current, name])),
  });

  const favorite = favoriteChoice ?? savedFavorite;
  const registro = saved?.registros.find(({ id }) => id === form.id);
  const gameNotes = useNotes(form.isNew ? '' : game.id, { snapshotMonth: null }).data;
  const notes = registro && saved && gameNotes ? notesOfRegistro(gameNotes, registro, saved.registros) : [];
  const notesRow = field('notes');
  const open = form.status !== null && isOpenRegistro({ status_after: form.status });
  const dropped = form.status === 'abandoned';
  const written = Boolean(form.review.trim());
  const lostStart = startLostNotice(form, today);
  const average = logCriteriaAverage(form.ratingDetails);

  const change = (next: Partial<RegistroForm>) => setForm(current => ({ ...current, ...next }));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(game, { ...form, spoiler: written && form.spoiler }, favorite === savedFavorite ? null : favorite);
    } catch (reason) {
      setSaving(false);
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar o registro.');
    }
  }

  function confirmRemove(target: GameLog) {
    if (!target.review) {
      onRemove(game, target);
      return;
    }
    Alert.alert('Apagar registro?', 'A resenha também será apagada.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => onRemove(game, target) },
    ]);
  }

  return (
    <Sheet
      visible={visible}
      title={draft.title}
      onClose={onClose}
      dirty={!saving && form.review.trim() !== draft.form.review.trim()}
      action={{ label: 'Salvar', loading: saving, onPress: () => void save() }}
    >
      <SheetScrollView contentContainerStyle={styles.body}>
        <View style={styles.game}>
          <GameCoverImage game={game} opens={!gameOnScreen} style={styles.cover} />
          <View style={styles.gameText}>
            <Text style={styles.gameTitle} numberOfLines={2}>{game.title}</Text>
            {game.release_year ? <Text style={styles.gameYear}>{game.release_year}</Text> : null}
          </View>
          <Pressable
            onPress={() => setFavoriteChoice(!favorite)}
            accessibilityRole="switch"
            accessibilityLabel="Favorito"
            accessibilityState={{ checked: favorite }}
            style={pressedStyle(styles.heart)}
          >
            <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={24} color={favorite ? colors.pink400 : colors.zinc400} />
          </Pressable>
        </View>

        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

        <View style={styles.card}>
          {closing ? null : (
            <FormRow label={registroLabels.started} value={dateText(form.start, today)} {...field('start')} first>
              <DateField value={form.start} today={today} onChange={start => change({ start })} />
            </FormRow>
          )}
          {open ? null : (
            <FormRow label={dropped ? registroLabels.dropped : registroLabels.finished} value={dateText(form.end, today)} {...field('end')} first={closing}>
              <DateField value={form.end} today={today} onChange={end => change({ end })} />
            </FormRow>
          )}
          {lostStart ? <Text style={styles.notice} accessibilityLiveRegion="polite">{lostStart}</Text> : null}
          {choosesResult(form) ? (
            <View style={[styles.row, styles.separated]}>
              <Text style={styles.rowLabel}>{registroLabels.result}</Text>
              <View style={styles.results}>
                {RESULTS.map(status => (
                  <Chip key={status} large label={GAME_STATUS_LABELS[status]} selected={form.status === status} onPress={() => change({ status })} />
                ))}
              </View>
            </View>
          ) : null}
        </View>

        <View style={[styles.card, styles.padded]}>
          <Text style={styles.label}>{registroLabels.rating}</Text>
          <RatingInput label={registroLabels.rating} value={form.rating} onChange={rating => change({ rating })} />
        </View>

        <View style={[styles.card, styles.padded]}>
          <Text style={styles.label}>{dropped ? registroLabels.dropReview : registroLabels.review}</Text>
          <TextInput
            value={form.review}
            onChangeText={review => change({ review })}
            placeholder="Opcional"
            placeholderTextColor={colors.zinc600}
            multiline
            maxLength={LOG_REVIEW_MAX_LENGTH}
            style={styles.review}
            accessibilityLabel={dropped ? registroLabels.dropReview : registroLabels.review}
          />
          <View style={styles.underReview}>
            {notes.length ? (
              <Pressable onPress={notesRow.onToggle} accessibilityRole="button" accessibilityState={{ expanded: notesRow.open }} style={pressedStyle(styles.notesLink)}>
                <Ionicons name="document-text-outline" size={16} color={colors.violet300} />
                <Text style={styles.notesLabel}>{notes.length === 1 ? '1 anotação' : `${notes.length} anotações`}</Text>
                <Ionicons name={notesRow.open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.violet300} />
              </Pressable>
            ) : <View />}
            <View
              style={!written && styles.hidden}
              pointerEvents={written ? 'auto' : 'none'}
              accessibilityElementsHidden={!written}
              importantForAccessibility={written ? 'auto' : 'no-hide-descendants'}
            >
              <Chip large label="Contém spoiler" selected={form.spoiler} onPress={() => change({ spoiler: !form.spoiler })} />
            </View>
          </View>
          {notesRow.open ? notes.map(note => (
            <View key={note.id} style={styles.note}>
              <Text style={styles.noteDate}>{formatShortDate(note.createdAt)}</Text>
              <Text style={styles.noteBody}>{note.body || 'Imagem'}</Text>
            </View>
          )) : null}
        </View>

        <View style={styles.card}>
          <FormRow label={registroLabels.platform} value={form.platform || 'Nenhuma'} {...field('platform')} first>
            <PlatformField game={game} value={form.platform} onChange={platform => change({ platform })} />
          </FormRow>
          <FormRow label="Notas por critério" value={average ? <Stars rating={average} /> : undefined} {...field('criteria')}>
            <View style={styles.criteria}>
              {LOG_CRITERIA.map(({ key, label }) => (
                <View key={key} style={styles.criterion}>
                  <Text style={styles.criterionLabel} numberOfLines={1}>{label}</Text>
                  <RatingInput
                    compact
                    label={label}
                    value={form.ratingDetails?.[key] ?? null}
                    onChange={value => {
                      const ratingDetails = cleanLogCriteria({ ...form.ratingDetails, [key]: value ?? undefined });
                      const followsAverage = !form.rating || form.rating === average;
                      change({ ratingDetails, ...(followsAverage && { rating: logCriteriaAverage(ratingDetails) }) });
                    }}
                  />
                </View>
              ))}
            </View>
          </FormRow>
          <FormRow label={registroLabels.visibility} value={DIARY_VISIBILITY_LABELS[form.visibility]} {...field('visibility')}>
            <View style={styles.chips}>
              {VISIBILITIES.map(visibility => (
                <Chip key={visibility} large label={DIARY_VISIBILITY_LABELS[visibility]} selected={form.visibility === visibility} onPress={() => change({ visibility })} />
              ))}
            </View>
          </FormRow>
        </View>

        {registro && !closing ? (
          <SheetRow icon="trash-outline" iconColor={colors.red400} label={registroLabels.remove} disabled={saving} onPress={() => confirmRemove(registro)} />
        ) : null}
      </SheetScrollView>
    </Sheet>
  );
}

function FormRow({ label, value, open, onToggle, first, children }: {
  label: string;
  value?: ReactNode;
  open: boolean;
  onToggle: () => void;
  first?: boolean;
  children: ReactNode;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={!first && styles.separated}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={typeof value === 'string' ? `${label}: ${value}` : label}
        accessibilityState={{ expanded: open }}
        style={pressedStyle(styles.row)}
      >
        <Text style={styles.rowLabel}>{label}</Text>
        {typeof value === 'string' ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : value}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.zinc500} />
      </Pressable>
      {open ? <View style={styles.rowContent}>{children}</View> : null}
    </View>
  );
}

function PlatformField({ game, value, onChange }: { game: DiaryGame; value: string | null; onChange: (value: string | null) => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { options, custom } = useMemo(() => logPlatformChoices({ gamePlatforms: game.platforms, current: value }), [game.platforms, value]);
  const [writing, setWriting] = useState(Boolean(custom));
  return (
    <View style={styles.platform}>
      <View style={styles.chips}>
        {options.map(option => (
          <Chip
            key={option}
            large
            label={option}
            selected={!writing && value === option}
            onPress={() => {
              setWriting(false);
              onChange(!writing && value === option ? null : option);
            }}
          />
        ))}
        <Chip
          large
          label="Outra"
          selected={writing}
          onPress={() => {
            setWriting(!writing);
            onChange(null);
          }}
        />
      </View>
      {writing ? (
        <TextInput
          value={value ?? ''}
          onChangeText={text => onChange(text || null)}
          placeholder="Escreva a plataforma"
          placeholderTextColor={colors.zinc600}
          style={styles.input}
          accessibilityLabel="Qual plataforma?"
          autoFocus={!value}
          maxLength={LOG_PLATFORM_MAX_LENGTH}
        />
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  body: { padding: spacing.lg, gap: spacing.md },
  game: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cover: { width: 44, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  gameText: { flex: 1, minWidth: 0 },
  gameTitle: { ...typography.h3, color: colors.foreground },
  gameYear: { ...typography.small, color: colors.zinc500, marginTop: 2 },
  heart: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, backgroundColor: colors.surfaceDeep },
  error: { fontSize: 14, fontWeight: '600', color: colors.red300 },
  card: { borderRadius: radii.xl, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  padded: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md },
  rowLabel: { flex: 1, fontSize: 15, color: colors.foreground },
  rowValue: { flexShrink: 1, maxWidth: '60%', fontSize: 15, color: colors.zinc400 },
  rowContent: { paddingHorizontal: spacing.md },
  notice: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, fontSize: 13, lineHeight: 18, color: colors.amber300 },
  results: { flexDirection: 'row', gap: spacing.xs },
  label: { fontSize: 13, fontWeight: '700', color: colors.zinc400 },
  review: { minHeight: 88, maxHeight: 200, marginTop: spacing.sm, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, color: colors.foreground, padding: spacing.md, textAlignVertical: 'top', fontSize: 15 },
  underReview: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  hidden: { opacity: 0 },
  notesLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  notesLabel: { fontSize: 14, fontWeight: '600', color: colors.violet300 },
  note: { paddingBottom: spacing.md },
  noteDate: { fontSize: 12, color: colors.zinc500 },
  noteBody: { fontSize: 14, lineHeight: 20, color: colors.zinc300 },
  platform: { gap: spacing.sm, paddingBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.sm },
  input: { height: 44, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, color: colors.foreground, paddingHorizontal: spacing.md, fontSize: 15 },
  criteria: { paddingBottom: spacing.sm },
  criterion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  criterionLabel: { flexShrink: 1, fontSize: 13, color: colors.zinc300 },
}));
