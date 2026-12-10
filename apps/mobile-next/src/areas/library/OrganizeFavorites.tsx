import { useState } from 'react';
import { View } from 'react-native';
import { useFavoriteActions, useFavoriteGames } from '@clube-do-jogo/client';
import type { FavoriteEntry } from '@clube-do-jogo/data';
import { isFavoriteHidden } from '@clube-do-jogo/domain';
import { GameRowBody } from '@/components/GameCollection';
import { toRegistroGame } from '@/components/registro-store';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { ListSkeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { Sheet } from '@/ui/sheet';
import { GamePicker } from './GamePicker';

const signature = (entries: readonly FavoriteEntry[]) => entries.map((entry) => `${entry.game.id}:${entry.hidden}`).join('|');

function Editor({ entries, picking, setPicking, draft, setDraft }: { entries: FavoriteEntry[]; picking: boolean; setPicking: (picking: boolean) => void; draft: FavoriteEntry[]; setDraft: (update: (list: FavoriteEntry[]) => FavoriteEntry[]) => void }) {
  const taken = new Set(draft.map((entry) => entry.game.id));
  if (picking)
    return (
      <View className="gap-3">
        <View className="-ml-2 self-start">
          <Button variant="plain" size="sm" icon="chevron-left" title="Favoritos" onPress={() => setPicking(false)} />
        </View>
        <GamePicker
          taken={taken}
          onPick={(game) => setDraft((list) => [{ game, position: null, hidden: false, created_at: new Date().toISOString() }, ...list])}
          onRemove={(game) => setDraft((list) => list.filter((entry) => entry.game.id !== game.id))}
        />
      </View>
    );
  return (
    <View className="gap-4 pb-2">
      <Text className="px-1 text-subhead text-label-2">{entries.length || draft.length ? 'Todos aparecem no seu perfil. Toque no olho para esconder um jogo.' : 'Os jogos que você favoritar aparecem no seu perfil.'}</Text>
      <Button variant="tinted" block icon="plus" title="Adicionar favorito" onPress={() => setPicking(true)} />
      {draft.length > 0 ? (
        <Card>
          {draft.map((entry, index) => (
            <View key={entry.game.id}>
              {index > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
              <View className="min-h-[67px] flex-row items-center gap-3 py-1.5 pl-4 pr-1">
                <View className="min-w-0 flex-1 flex-row items-center gap-3" style={{ opacity: entry.hidden ? 0.45 : 1 }}>
                  <GameRowBody game={toRegistroGame(entry.game)} aside={entry.hidden ? <Text className="text-footnote text-label-2">Escondido</Text> : null} />
                </View>
                <IconButton
                  icon={entry.hidden ? 'eye-off' : 'eye'}
                  variant="plain"
                  label={entry.hidden ? 'Mostrar no perfil' : 'Esconder do perfil'}
                  onPress={() => setDraft((list) => list.map((item) => (item.game.id === entry.game.id ? { ...item, hidden: !item.hidden } : item)))}
                />
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

function OrganizeSheet({ open, onClose, onClosed, entries }: { open: boolean; onClose: () => void; onClosed: () => void; entries: FavoriteEntry[] }) {
  const { arrangeFavorites } = useFavoriteActions();
  const [initial] = useState(entries);
  const [draft, setDraft] = useState(entries);
  const [picking, setPicking] = useState(false);
  const changed = signature(draft) !== signature(initial);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      title="Favoritos do perfil"
      size="full"
      dirty={changed}
      footer={
        picking ? undefined : (
          <Button
            block
            title="Salvar favoritos"
            disabled={!changed}
            onPress={() => {
              onClose();
              void arrangeFavorites(draft, initial);
            }}
          />
        )
      }
    >
      <Editor entries={initial} picking={picking} setPicking={setPicking} draft={draft} setDraft={setDraft} />
    </Sheet>
  );
}

export function OrganizeFavorites({ open, onClose }: { open: boolean; onClose: () => void }) {
  const favorites = useFavoriteGames();
  const [round, setRound] = useState(0);
  if (!favorites.data) return open ? <Sheet open onClose={onClose} title="Favoritos do perfil">
        <ListSkeleton />
      </Sheet> : null;
  return <OrganizeSheet key={round} open={open} onClose={onClose} onClosed={() => setRound((n) => n + 1)} entries={favorites.data.map((entry) => ({ ...entry, hidden: isFavoriteHidden(entry) }))} />;
}
