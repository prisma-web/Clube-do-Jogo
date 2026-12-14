import { useEffect, useRef, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import type { FollowedRegistro } from '@clube-do-jogo/data';
import { useFavorite, useFavoriteActions } from '@clube-do-jogo/client';
import { addToVoteLabels, canWant, gameMenuLabels, GAME_STATUS_LABELS, gameActions, latestRegistro, registroDateLabel, segmentLayout, todayISO, type GameAction, type GameLog, type GameRegistros, type GameStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { LikeButton } from '@/ui/like';
import { Card, ListRow } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { useAddToList } from './add-to-list';
import { notesHref } from './game-menu';
import { useAddToVote } from './add-to-vote';
import type { RegistroGame } from './registro-store';
import { SavePoint, SavePointLabel, useSavePointMs } from './save-point';
import { useGameActions } from './use-game-actions';
import { bounded, FEW_MAX } from '@/ui/bounded';

const SECOND_TAP_MS = 600;

export function RegistroActions({ game, registros, onRun }: { game: RegistroGame; registros: GameRegistros; onRun?: (action: GameAction) => void }) {
  const { run } = useGameActions();
  const lastTap = useRef(Number.NEGATIVE_INFINITY);
  const [saving, setSaving] = useState<GameAction[] | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveMs = useSavePointMs();
  useEffect(() => () => clearTimeout(settle.current), []);
  const actions = saving ?? gameActions(registros.status, latestRegistro(registros.registros));
  return (
    <View accessibilityRole="toolbar" accessibilityLabel={`Registrar ${game.title}`} className="flex-row flex-wrap gap-2 pb-2">
      {bounded(actions, FEW_MAX).map((action) => {
        const grow = action.primary ? 1.6 : 1;
        const button = (
          <Button
            key={action.id}
            title={action.label}
            variant={action.primary ? 'filled' : 'gray'}
            grow={grow}
            className="min-w-0 px-2"
            textClassName="text-subhead font-semibold"
            wrapTitle={action.id === 'start' ? (title) => <SavePointLabel playing={!!saving}>{title}</SavePointLabel> : undefined}
            onPress={() => {
              const now = Date.now();
              if (now - lastTap.current < SECOND_TAP_MS) return;
              lastTap.current = now;
              if (action.id !== 'start') {
                void run(game, action);
                return onRun?.(action);
              }
              haptic.tick();
              setSaving(actions);
              requestAnimationFrame(() => requestAnimationFrame(() => void run(game, action)));
              clearTimeout(settle.current);
              settle.current = setTimeout(() => {
                setSaving(null);
                onRun?.(action);
              }, saveMs);
            }}
          />
        );
        if (action.id !== 'start') return button;
        return (
          <SavePoint key={action.id} playing={!!saving} primary={action.primary} grow={grow}>
            {button}
          </SavePoint>
        );
      })}
    </View>
  );
}

export function RegistroRow({ registro, onOpen }: { registro: GameLog; onOpen: () => void }) {
  const details = [registro.status_after && GAME_STATUS_LABELS[registro.status_after], registro.platform].filter(Boolean).join(' · ');
  return <ListRow onPress={onOpen} chevron title={registroDateLabel(registro, todayISO())} subtitle={registro.review ? `“${registro.review}”` : details || undefined} trailing={<Stars rating={registro.rating} size="sm" />} />;
}

export function FollowedRegistroRow({ followed: { user, registro } }: { followed: FollowedRegistro }) {
  const review = registro.review && (registro.spoiler ? 'Resenha com spoilers' : `“${registro.review}”`);
  return (
    <ListRow
      onPress={() => go(`/perfil/${user.id}`)}
      leading={<Avatar src={user.avatar_url} crop={user.avatar_crop} name={user.name} size={36} />}
      title={user.name}
      subtitle={review || (registro.status_after && GAME_STATUS_LABELS[registro.status_after]) || undefined}
      trailing={<Stars rating={registro.rating} size="sm" />}
    />
  );
}

const TILE_LABEL_INSET = 2;
const CARD_EDGES = 2;

function TileLabel({ children }: { children: string }) {
  return (
    <Text numberOfLines={1} className="self-stretch text-center text-caption text-label-2" style={{ paddingHorizontal: TILE_LABEL_INSET }}>
      {children}
    </Text>
  );
}

interface TileFit {
  style: { width: number } | { flex: number };
  compact: boolean;
}

function useTileFit(labels: readonly string[]) {
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState<Record<string, number>>({});
  const measured = room > 0 && labels.every((label) => natural[label] !== undefined);
  const layout = measured ? segmentLayout(labels.map((label) => natural[label] + TILE_LABEL_INSET * 2), room, true) : null;
  const fit = (index: number): TileFit => ({
    style: layout?.fit === 'content' ? { width: layout.widths[index] } : { flex: 1 },
    compact: layout?.fit === 'compact',
  });
  const probe = (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="absolute left-0 top-0 flex-row opacity-0">
      {bounded(labels, FEW_MAX).map((label) => (
        <Text
          key={label}
          onLayout={(event) => {
            const width = event.nativeEvent.layout.width;
            setNatural((known) => (known[label] === width ? known : { ...known, [label]: width }));
          }}
          className="shrink-0 text-caption"
        >
          {label}
        </Text>
      ))}
    </View>
  );
  return { fit, probe, onLayout: (event: LayoutChangeEvent) => setRoom(Math.max(0, event.nativeEvent.layout.width - CARD_EDGES)) };
}

function Tile({ label, onPress, children, selected, fit }: { label: string; onPress: () => void; children: React.ReactNode; selected?: boolean; fit: TileFit }) {
  return (
    <Press feedback="row" label={label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress} style={fit.style} className="h-[3.75rem] min-w-0 items-center justify-center gap-1">
      {children}
    </Press>
  );
}

export function GameTiles({ game, status }: { game: RegistroGame; status: GameStatus | null }) {
  const favorite = useFavorite(game.id);
  const { setFavorite } = useFavoriteActions();
  const { want } = useGameActions();
  const { clubs, isDemo } = useApp();
  const addToVote = useAddToVote();
  const addToList = useAddToList();
  const wanted = status === 'want';
  const wantable = canWant(status);
  const votable = clubs.length > 0 || isDemo;
  const labels: string[] = [wantable && gameMenuLabels.wantShort, gameMenuLabels.favoriteShort, gameMenuLabels.listShort, votable && addToVoteLabels.short, gameMenuLabels.notes].filter((label) => label !== false);
  const tiles = useTileFit(labels);
  const fitOf = (label: string) => tiles.fit(labels.indexOf(label));
  const caption = (label: string) => (fitOf(label).compact ? null : <TileLabel>{label}</TileLabel>);
  const favoriteFit = fitOf(gameMenuLabels.favoriteShort);
  return (
    <View onLayout={tiles.onLayout}>
      {tiles.probe}
      <Card className="flex-row overflow-hidden">
        {wantable ? (
          <Tile label={GAME_STATUS_LABELS.want} selected={wanted} fit={fitOf(gameMenuLabels.wantShort)} onPress={() => void want(game, !wanted)}>
            <Icon name="bookmark" size={22} fill={wanted} color={wanted ? 'accent-text' : 'label'} />
            {caption(gameMenuLabels.wantShort)}
          </Tile>
        ) : null}
        <View style={favoriteFit.style} className="min-w-0">
          <LikeButton liked={favorite.data ?? false} onLikedChange={(next) => void setFavorite(game, next)} className="h-[3.75rem] min-w-0 items-center justify-center gap-1">
            {caption(gameMenuLabels.favoriteShort)}
          </LikeButton>
        </View>
        <Tile label={gameMenuLabels.list} fit={fitOf(gameMenuLabels.listShort)} onPress={() => addToList(game)}>
          <Icon name="list-plus" size={22} />
          {caption(gameMenuLabels.listShort)}
        </Tile>
        {votable ? (
          <Tile label={addToVoteLabels.action} fit={fitOf(addToVoteLabels.short)} onPress={() => void addToVote(game)}>
            <Icon name="circle-check" size={22} />
            {caption(addToVoteLabels.short)}
          </Tile>
        ) : null}
        <Tile label={gameMenuLabels.notes} fit={fitOf(gameMenuLabels.notes)} onPress={() => go(notesHref(game.id))}>
          <Icon name="notebook-pen" size={22} />
          {caption(gameMenuLabels.notes)}
        </Tile>
      </Card>
    </View>
  );
}
