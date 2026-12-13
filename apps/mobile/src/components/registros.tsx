import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { FollowedRegistro } from '@clube-do-jogo/data';
import { useFavorite, useFavoriteActions } from '@clube-do-jogo/client';
import { addToVoteLabels, canWant, gameMenuLabels, GAME_STATUS_LABELS, gameActions, latestRegistro, registroDateLabel, todayISO, type GameAction, type GameLog, type GameRegistros, type GameStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { LikeButton } from '@/ui/like';
import { Card, ListRow } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { useAddToList } from './add-to-list';
import { notesHref } from './game-menu';
import { useAddToVote } from './add-to-vote';
import type { RegistroGame } from './registro-store';
import { SavePoint, useSavePointMs } from './save-point';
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
      {bounded(actions, FEW_MAX).map((action) => (
        <Button
          key={action.id}
          title={saving && action.id === 'start' ? undefined : action.label}
          label={action.label}
          variant={action.primary ? 'filled' : 'gray'}
          grow={action.primary ? 1.6 : 1}
          className="min-w-0 px-2"
          textClassName="text-subhead font-semibold"
          onPress={() => {
            const now = Date.now();
            if (now - lastTap.current < SECOND_TAP_MS) return;
            lastTap.current = now;
            void run(game, action);
            if (action.id !== 'start') return onRun?.(action);
            setSaving(actions);
            clearTimeout(settle.current);
            settle.current = setTimeout(() => {
              setSaving(null);
              onRun?.(action);
            }, saveMs);
          }}
        >
          {saving && action.id === 'start' ? <SavePoint primary={action.primary} /> : null}
        </Button>
      ))}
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

function TileLabel({ children }: { children: string }) {
  return (
    <Text numberOfLines={1} className="self-stretch px-0.5 text-center text-caption text-label-2">
      {children}
    </Text>
  );
}

function Tile({ label, onPress, children, selected }: { label: string; onPress: () => void; children: React.ReactNode; selected?: boolean }) {
  return (
    <Press feedback="row" label={label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress} className="h-[3.75rem] min-w-0 flex-1 items-center justify-center gap-1">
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
  return (
    <Card className="flex-row overflow-hidden">
      {canWant(status) ? (
        <Tile label={GAME_STATUS_LABELS.want} selected={wanted} onPress={() => void want(game, !wanted)}>
          <Icon name="bookmark" size={22} fill={wanted} color={wanted ? 'accent-text' : 'label'} />
          <TileLabel>{gameMenuLabels.wantShort}</TileLabel>
        </Tile>
      ) : null}
      <LikeButton liked={favorite.data ?? false} onLikedChange={(next) => void setFavorite(game, next)} className="h-[3.75rem] min-w-0 flex-1 items-center justify-center gap-1">
        <TileLabel>{gameMenuLabels.favoriteShort}</TileLabel>
      </LikeButton>
      <Tile label={gameMenuLabels.list} onPress={() => addToList(game)}>
        <Icon name="list-plus" size={22} />
        <TileLabel>{gameMenuLabels.listShort}</TileLabel>
      </Tile>
      {clubs.length > 0 || isDemo ? (
        <Tile label={addToVoteLabels.action} onPress={() => void addToVote(game)}>
          <Icon name="circle-check" size={22} />
          <TileLabel>{addToVoteLabels.short}</TileLabel>
        </Tile>
      ) : null}
      <Tile label={gameMenuLabels.notes} onPress={() => go(notesHref(game.id))}>
        <Icon name="notebook-pen" size={22} />
        <TileLabel>{gameMenuLabels.notes}</TileLabel>
      </Tile>
    </Card>
  );
}
