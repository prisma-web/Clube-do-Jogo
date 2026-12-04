import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { GAME_STATUSES, countGames, type GameLog, type GameStatus } from '@clube-do-jogo/domain';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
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

interface MenuExtra {
  label: string;
  icon: IconName;
  onPress: () => void;
}

interface GameActions {
  openLog(game: DiaryGame, entry?: GameLog | null): void;
  openStatus(game: DiaryGame): void;
  openList(game: DiaryGame): void;
  openMenu(game: DiaryGame, extra?: MenuExtra): void;
}

const GameActionsContext = createContext<GameActions | null>(null);

type Layer =
  | { kind: 'log'; game: DiaryGame; entry?: GameLog | null; opened: number }
  | { kind: 'status'; game: DiaryGame }
  | { kind: 'list'; game: DiaryGame }
  | { kind: 'menu'; game: DiaryGame; extra?: MenuExtra };

export function GameActionsProvider({ children }: { children: ReactNode }) {
  const { layer, open, close } = useSheetLayer<Layer>();
  const [lastLog, setLastLog] = useState<Extract<Layer, { kind: 'log' }> | null>(null);
  if (layer?.kind === 'log' && layer !== lastLog) setLastLog(layer);
  const value = useMemo<GameActions>(() => ({
    openLog: (game, entry) => open({ kind: 'log', game, entry, opened: Date.now() }),
    openStatus: game => open({ kind: 'status', game }),
    openList: game => open({ kind: 'list', game }),
    openMenu: (game, extra) => {
      Vibration.vibrate(12);
      open({ kind: 'menu', game, extra });
    },
  }), [open]);


  return (
    <GameActionsContext.Provider value={value}>
      {children}
      <LogGameSheet
        visible={layer?.kind === 'log'}
        game={lastLog?.game ?? null}
        entry={lastLog?.entry ?? null}
        formKey={lastLog?.opened}
        onClose={close}
      />
      {layer?.kind === 'status' ? <StatusSheet game={layer.game} onClose={close} /> : null}
      {layer?.kind === 'list' ? <ListSheet game={layer.game} onClose={close} /> : null}
      {layer?.kind === 'menu' ? <MenuSheet game={layer.game} extra={layer.extra} actions={value} onClose={close} /> : null}
    </GameActionsContext.Provider>
  );
}

export function useGameActions(): GameActions {
  const value = useContext(GameActionsContext);
  if (!value) throw new Error('useGameActions precisa estar dentro de GameActionsProvider.');
  return value;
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
      <SheetScrollView contentContainerStyle={styles.list}>
        <Text style={styles.subtitle} numberOfLines={1}>{game.title}</Text>
        {GAME_STATUSES.map(status => (
          <SheetRow
            key={status}
            icon={meta[status].icon}
            iconColor={meta[status].color}
            label={meta[status].label}
            selected={current === status}
            onPress={() => choose(status)}
          />
        ))}
        {current ? <SheetRow icon="remove-circle-outline" iconColor={colors.red400} label="Remover status" onPress={() => choose(null)} /> : null}
      </SheetScrollView>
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
  const loading = useLoadingHold(lists.isLoading || memberships.isLoading);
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
    <Sheet visible title="Adicionar a uma lista" onClose={onClose} dirty={Boolean(title.trim())}>
      <SheetScrollView contentContainerStyle={styles.list}>
        <Text style={styles.subtitle} numberOfLines={1}>{game.title}</Text>
        {loading.hold ? (
          <View style={styles.loading}>{loading.visible ? <ActivityIndicator color={colors.violet400} /> : null}</View>
        ) : (lists.data ?? []).map(list => {
          const added = inList.has(list.id);
          return (
            <SheetRow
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
      </SheetScrollView>
    </Sheet>
  );
}

function MenuSheet({ game, extra, actions, onClose }: { game: DiaryGame; extra?: MenuExtra; actions: GameActions; onClose: () => void }) {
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
      <SheetScrollView contentContainerStyle={styles.list}>
        <SheetRow icon="create-outline" label="Registrar" onPress={() => actions.openLog(game)} />
        <SheetRow
          icon={status ? meta[status].icon : 'ellipse-outline'}
          iconColor={status ? meta[status].color : undefined}
          label="Status"
          detail={status ? meta[status].label : diary.isLoading ? undefined : 'Definir'}
          onPress={() => actions.openStatus(game)}
        />
        <SheetRow
          icon={isFavorite ? 'heart' : 'heart-outline'}
          iconColor={isFavorite ? colors.pink400 : undefined}
          label={isFavorite ? 'Remover dos favoritos' : 'Favorito'}
          disabled={favorite.data === undefined}
          onPress={() => {
            setFavorite.mutate({ gameId: game.id, favorite: !isFavorite });
            onClose();
          }}
        />
        <SheetRow icon="list-outline" label="Adicionar a uma lista" onPress={() => actions.openList(game)} />
        {extra ? (
          <SheetRow
            icon={extra.icon}
            label={extra.label}
            onPress={() => {
              extra.onPress();
              onClose();
            }}
          />
        ) : null}
        <SheetRow
          icon="information-circle-outline"
          label="Abrir ficha"
          onPress={() => {
            onClose();
            router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } });
          }}
        />
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  list: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  subtitle: { ...typography.small, color: colors.zinc500, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  loading: { height: 144, alignItems: 'center', justifyContent: 'center' },
  newList: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  input: { flex: 1, height: 44, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, color: colors.foreground, paddingHorizontal: spacing.md, fontSize: 14 },
  addButton: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.violet500 },
  addButtonOff: { opacity: 0.4 },
  error: { color: colors.red300, fontSize: 13, fontWeight: '600', paddingHorizontal: spacing.md },
}));
