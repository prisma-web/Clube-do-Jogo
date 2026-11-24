import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { GAME_STATUSES, countGames, type GameLog, type GameStatus } from '@clube-do-jogo/domain';
import { Sheet } from '@/components/Sheet';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import {
  useCreateList,
  useGameDiary,
  useIsFavorite,
  useListMemberships,
  useLists,
  useSetFavorite,
  useSetGameStatus,
  useToggleListItem,
  type DiaryGame,
} from '@/state/diary-queries';
import { LogGameSheet } from './LogGameSheet';
import { gameStatusMeta, type IconName } from './status-meta';

interface GameActions {
  /** Opens "Registrar" for a new session, or the given log for editing. */
  openLog(game: DiaryGame, entry?: GameLog | null): void;
  openStatus(game: DiaryGame): void;
  openList(game: DiaryGame): void;
  /** The long-press menu of a game: a shortcut, never the only way to any of its actions. */
  openMenu(game: DiaryGame): void;
}

const GameActionsContext = createContext<GameActions | null>(null);

type Layer =
  | { kind: 'log'; game: DiaryGame; entry?: GameLog | null; opened: number }
  | { kind: 'status'; game: DiaryGame }
  | { kind: 'list'; game: DiaryGame }
  | { kind: 'menu'; game: DiaryGame };

/**
 * The personal sheets of any game (Registrar, Status, Lista and the long-press menu), mounted once for the
 * signed-in app so every screen opens the same ones. Android's back button closes the open sheet (Modal).
 */
export function GameActionsProvider({ children }: { children: ReactNode }) {
  const [layer, setLayerState] = useState<Layer | null>(null);
  const current = useRef<Layer | null>(null);
  const switching = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setLayer = useCallback((next: Layer | null) => {
    current.current = next;
    setLayerState(next);
  }, []);
  const close = useCallback(() => setLayer(null), [setLayer]);
  /** One sheet at a time: a sheet opened from another waits for the first to slide away. */
  const open = useCallback((next: Layer) => {
    if (switching.current) clearTimeout(switching.current);
    if (!current.current) {
      setLayer(next);
      return;
    }
    setLayer(null);
    switching.current = setTimeout(() => setLayer(next), 320);
  }, [setLayer]);
  const value = useMemo<GameActions>(() => ({
    openLog: (game, entry) => open({ kind: 'log', game, entry, opened: Date.now() }),
    openStatus: game => open({ kind: 'status', game }),
    openList: game => open({ kind: 'list', game }),
    openMenu: game => {
      Vibration.vibrate(12);
      open({ kind: 'menu', game });
    },
  }), [open]);

  // The form stays on screen while its sheet slides away.
  const lastLog = useRef<Extract<Layer, { kind: 'log' }> | null>(null);
  if (layer?.kind === 'log') lastLog.current = layer;

  return (
    <GameActionsContext.Provider value={value}>
      {children}
      <LogGameSheet
        visible={layer?.kind === 'log'}
        game={lastLog.current?.game ?? null}
        entry={lastLog.current?.entry ?? null}
        formKey={lastLog.current?.opened}
        onClose={close}
      />
      {layer?.kind === 'status' ? <StatusSheet game={layer.game} onClose={close} /> : null}
      {layer?.kind === 'list' ? <ListSheet game={layer.game} onClose={close} /> : null}
      {layer?.kind === 'menu' ? <MenuSheet game={layer.game} actions={value} onClose={close} /> : null}
    </GameActionsContext.Provider>
  );
}

export function useGameActions(): GameActions {
  const value = useContext(GameActionsContext);
  if (!value) throw new Error('useGameActions precisa estar dentro de GameActionsProvider.');
  return value;
}

function Row({ icon, iconColor, label, detail, selected, onPress, disabled }: {
  icon: IconName;
  iconColor?: string;
  label: string;
  detail?: string;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <Ionicons name={icon} size={20} color={iconColor || colors.zinc300} />
      <Text style={[styles.rowLabel, selected && styles.rowLabelOn]} numberOfLines={1}>{label}</Text>
      {detail ? <Text style={styles.rowDetail} numberOfLines={1}>{detail}</Text> : null}
      {selected ? <Ionicons name="checkmark" size={18} color={colors.violet300} /> : null}
    </Pressable>
  );
}

function StatusSheet({ game, onClose }: { game: DiaryGame; onClose: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const meta = gameStatusMeta(colors);
  const diary = useGameDiary(game.id);
  const setStatus = useSetGameStatus();
  const current = diary.data?.status ?? null;
  const choose = (status: GameStatus | null) => {
    if (status !== current) setStatus.mutate({ gameId: game.id, status });
    onClose();
  };
  return (
    <Sheet visible title="Status" onClose={onClose}>
      <ScrollView contentContainerStyle={styles.list}>
        <Text style={styles.subtitle} numberOfLines={1}>{game.title}</Text>
        {GAME_STATUSES.map(status => (
          <Row
            key={status}
            icon={meta[status].icon}
            iconColor={meta[status].color}
            label={meta[status].label}
            selected={current === status}
            onPress={() => choose(status)}
          />
        ))}
        {current ? <Row icon="remove-circle-outline" iconColor={colors.red400} label="Remover status" onPress={() => choose(null)} /> : null}
      </ScrollView>
    </Sheet>
  );
}

function ListSheet({ game, onClose }: { game: DiaryGame; onClose: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const lists = useLists();
  const memberships = useListMemberships(game.id);
  const toggle = useToggleListItem();
  const create = useCreateList();
  const [title, setTitle] = useState('');
  const inList = new Set(memberships.data ?? []);

  function addNew() {
    const name = title.trim();
    if (!name) return;
    create.mutate({ title: name, visibility: 'followers' }, {
      onSuccess: list => {
        setTitle('');
        toggle.mutate({ listId: list.id, gameId: game.id, add: true });
      },
    });
  }

  return (
    <Sheet visible title="Adicionar a uma lista" onClose={onClose} avoidKeyboard>
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <Text style={styles.subtitle} numberOfLines={1}>{game.title}</Text>
        {lists.isLoading || memberships.isLoading ? <ActivityIndicator color={colors.violet400} style={styles.loading} /> : null}
        {(lists.data ?? []).map(list => {
          const added = inList.has(list.id);
          return (
            <Row
              key={list.id}
              icon={added ? 'checkmark-circle' : 'add-circle-outline'}
              iconColor={added ? colors.violet300 : colors.zinc400}
              label={list.title}
              detail={countGames(list.item_count)}
              onPress={() => toggle.mutate({ listId: list.id, gameId: game.id, add: !added })}
              disabled={toggle.isPending}
            />
          );
        })}
        <View style={styles.newList}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Nova lista"
            placeholderTextColor={colors.zinc600}
            style={styles.input}
            onSubmitEditing={addNew}
            returnKeyType="done"
            maxLength={120}
            accessibilityLabel="Nome da nova lista"
          />
          <Pressable
            onPress={addNew}
            disabled={!title.trim() || create.isPending}
            accessibilityRole="button"
            accessibilityLabel="Criar lista"
            style={[styles.addButton, !title.trim() && styles.addButtonOff]}
          >
            {create.isPending ? <ActivityIndicator color={colors.primaryOn} size="small" /> : <Ionicons name="add" size={20} color={colors.primaryOn} />}
          </Pressable>
        </View>
        {lists.error || toggle.error || create.error ? (
          <Text style={styles.error} accessibilityRole="alert">{(lists.error || toggle.error || create.error)!.message}</Text>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

function MenuSheet({ game, actions, onClose }: { game: DiaryGame; actions: GameActions; onClose: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const meta = gameStatusMeta(colors);
  const diary = useGameDiary(game.id);
  const favorite = useIsFavorite(game.id);
  const setFavorite = useSetFavorite();
  const status = diary.data?.status ?? null;
  const isFavorite = favorite.data ?? false;
  return (
    <Sheet visible title={game.title} onClose={onClose}>
      <View style={styles.list}>
        <Row icon="create-outline" label="Registrar" onPress={() => actions.openLog(game)} />
        <Row
          icon={status ? meta[status].icon : 'ellipse-outline'}
          iconColor={status ? meta[status].color : undefined}
          label="Status"
          detail={status ? meta[status].label : 'Definir'}
          onPress={() => actions.openStatus(game)}
        />
        <Row
          icon={isFavorite ? 'heart' : 'heart-outline'}
          iconColor={isFavorite ? colors.pink400 : undefined}
          label={isFavorite ? 'Remover dos favoritos' : 'Favorito'}
          disabled={favorite.data === undefined}
          onPress={() => {
            setFavorite.mutate({ gameId: game.id, favorite: !isFavorite });
            onClose();
          }}
        />
        <Row icon="list-outline" label="Adicionar a uma lista" onPress={() => actions.openList(game)} />
        <Row
          icon="information-circle-outline"
          label="Abrir ficha"
          onPress={() => {
            onClose();
            router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } });
          }}
        />
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  list: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  subtitle: { ...typography.small, color: colors.zinc500, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  loading: { paddingVertical: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radii.md },
  rowPressed: { backgroundColor: colors.surfaceSoft },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
  rowLabelOn: { color: colors.violet300, fontWeight: '800' },
  rowDetail: { fontSize: 13, color: colors.zinc500, maxWidth: '40%' },
  newList: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  input: { flex: 1, height: 44, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, color: colors.foreground, paddingHorizontal: spacing.md, fontSize: 14 },
  addButton: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.violet500 },
  addButtonOff: { opacity: 0.4 },
  error: { color: colors.red300, fontSize: 13, fontWeight: '600', paddingHorizontal: spacing.md },
}));
