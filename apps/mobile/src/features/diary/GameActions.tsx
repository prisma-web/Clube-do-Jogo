import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import {
  GAME_STATUS_LABELS,
  actionForm,
  countGames,
  editForm,
  formChange,
  gameActionLabels,
  instantChange,
  latestRegistro,
  registroLabels,
  registroMessages,
  todayISO,
  type DiaryVisibility,
  type GameLog,
  type RegistroForm,
} from '@clube-do-jogo/domain';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { useApp } from '@/state/app-provider';
import { useCreateList, useDiaryVisibility, useListMemberships, useLists, useSetFavorite, useToggleListItem, type DiaryGame } from '@/state/diary-queries';
import { useGameRegistros, useRegistroWrites, type WrittenRegistro } from '@/state/registro-queries';
import { GameTiles } from './GameTiles';
import { RegistroActions } from './RegistroActions';
import { RegistroSheet, type RegistroDraft } from './RegistroSheet';
import { GameActionsContext, type GameActions, type MenuExtra } from './game-actions-context';

type Layer =
  | { kind: 'form'; draft: RegistroDraft; opened: string }
  | { kind: 'list'; game: DiaryGame }
  | { kind: 'menu'; game: DiaryGame; extra?: MenuExtra };

function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'Não foi possível concluir. Tente de novo.';
}

export function GameActionsProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useApp();
  const { layer, open, close } = useSheetLayer<Layer>();
  const { read, save, remove, want } = useRegistroWrites();
  const { mutate: setFavorite } = useSetFavorite();
  const preferred = useDiaryVisibility().data;
  const visibility: DiaryVisibility = isDemo ? 'public' : preferred ?? 'private';
  const [form, setForm] = useState<Extract<Layer, { kind: 'form' }> | null>(null);
  const [message, setMessage] = useState<SnackbarMessage | null>(null);
  const pathname = usePathname();
  const [messagePath, setMessagePath] = useState(pathname);
  const closeMessage = useCallback(() => setMessage(null), []);
  if (layer?.kind === 'form' && layer !== form) setForm(layer);
  if (pathname !== messagePath) {
    setMessagePath(pathname);
    setMessage(null);
  }

  const value = useMemo<GameActions>(() => {
    const openForm = (draft: RegistroDraft) => open({ kind: 'form', draft, opened: randomUUID() });
    return {
      run: (game, action) => {
        const latest = latestRegistro(read(game.id)?.registros ?? []);
        const today = todayISO();
        if (action.opensForm) {
          openForm({
            game,
            title: gameActionLabels[action.id],
            closing: action.id !== 'rate',
            form: actionForm(action.id, { latest, newId: randomUUID(), today, visibility }),
          });
          return;
        }
        const change = instantChange(action.id, { latest, newId: randomUUID(), today });
        const written = save(game.id, change, change.id === latest?.id ? latest.status_after : null, visibility);
        setMessage(undoable(registroMessages[action.id], written, setMessage));
        written.done.catch(error => setMessage({ text: reason(error) }));
      },
      edit: (game, registro) => openForm({ game, title: registroLabels.edit, closing: false, form: editForm(registro) }),
      want: (game, wanted) => {
        want(game.id, wanted).done.catch(error => setMessage({ text: reason(error) }));
      },
      openList: game => open({ kind: 'list', game }),
      openMenu: (game, extra) => {
        Vibration.vibrate(12);
        open({ kind: 'menu', game, extra });
      },
    };
  }, [open, read, save, visibility, want]);

  async function saveForm(game: DiaryGame, next: RegistroForm, favorite: boolean | null) {
    const written = save(game.id, formChange(next), next.expectedStatus, next.visibility);
    try {
      await written.done;
    } catch (error) {
      setMessage({ text: reason(error) });
      throw error;
    }
    if (favorite !== null) setFavorite({ gameId: game.id, favorite });
    close();
    setMessage(undoable(registroMessages.saved, written, setMessage));
  }

  function removeRegistro(game: DiaryGame, registro: GameLog) {
    close();
    const written = remove(game.id, registro.id);
    setMessage(undoable(registroMessages.removed, written, setMessage));
    written.done.catch(error => setMessage({ text: reason(error) }));
  }

  return (
    <GameActionsContext.Provider value={value}>
      {children}
      {message ? <Snackbar message={message} onClose={closeMessage} /> : null}
      {form ? (
        <RegistroSheet
          key={form.opened}
          visible={layer === form}
          draft={form.draft}
          onSave={saveForm}
          onRemove={removeRegistro}
          onClose={close}
        />
      ) : null}
      {layer?.kind === 'list' ? <ListSheet game={layer.game} onClose={close} /> : null}
      {layer?.kind === 'menu' ? <MenuSheet game={layer.game} extra={layer.extra} onClose={close} /> : null}
    </GameActionsContext.Provider>
  );
}

function undoable(text: string, written: WrittenRegistro, show: (message: SnackbarMessage) => void): SnackbarMessage {
  return {
    text,
    action: { label: registroLabels.undo, onPress: () => void written.undo().catch(error => show({ text: reason(error) })) },
  };
}

function ListSheet({ game, onClose }: { game: DiaryGame; onClose: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const lists = useLists();
  const memberships = useListMemberships(game.id);
  const toggle = useToggleListItem();
  const create = useCreateList();
  const visibility = useDiaryVisibility().data ?? 'followers';
  const [title, setTitle] = useState('');
  const loading = useLoadingHold(lists.isLoading || memberships.isLoading);
  const inList = new Set(memberships.data ?? []);

  function addNew() {
    const name = title.trim();
    if (!name) return;
    create.mutate({ title: name, visibility }, {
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

function MenuSheet({ game, extra, onClose }: { game: DiaryGame; extra?: MenuExtra; onClose: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const { data } = useGameRegistros(game.id);
  const count = data?.registros.length ?? 0;
  const status = data?.status;
  return (
    <Sheet visible title={game.title} description={status ? GAME_STATUS_LABELS[status] : ' '} onClose={onClose}>
      <SheetScrollView contentContainerStyle={styles.menu}>
        {count ? (
          <SheetRow
            icon="time-outline"
            label={registroLabels.section}
            detail={String(count)}
            onPress={() => {
              onClose();
              router.push({ pathname: '/(app)/jogos/[id]/registros', params: { id: game.id } });
            }}
          />
        ) : null}
        <RegistroActions game={game} onInstant={onClose} />
        <GameTiles game={game} onLeave={onClose} />
        <View>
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
        </View>
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  list: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  menu: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  subtitle: { ...typography.small, color: colors.zinc500, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  loading: { height: 144, alignItems: 'center', justifyContent: 'center' },
  newList: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  input: { flex: 1, height: 44, borderRadius: radii.md, backgroundColor: colors.surfaceDeep, color: colors.foreground, paddingHorizontal: spacing.md, fontSize: 14 },
  addButton: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.violet500 },
  addButtonOff: { opacity: 0.4 },
  error: { color: colors.red300, fontSize: 13, fontWeight: '600', paddingHorizontal: spacing.md },
}));
