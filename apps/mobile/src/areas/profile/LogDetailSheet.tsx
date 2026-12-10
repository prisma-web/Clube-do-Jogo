import { useState } from 'react';
import { View } from 'react-native';
import type { DiaryEntry } from '@clube-do-jogo/data';
import { GAME_STATUS_LABELS, profileLabels, recordTitle, registroDateLabel, todayISO } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { REM } from '@/theme';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Poster } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { Sheet } from '@/ui/sheet';
import { useGameActions } from '@/components/use-game-actions';
import { gamePath, ReviewText } from './parts';

export function LogDetailSheet({ entry, onClose, author }: { entry: DiaryEntry | null; onClose: () => void; author?: string | null }) {
  const [last, setLast] = useState(entry);
  if (entry && entry !== last) setLast(entry);
  const shown = entry || last;
  return (
    <Sheet open={!!entry} onClose={onClose} title={recordTitle(author)}>
      {shown ? (
        <View className="gap-5">
          <View className="min-w-0 flex-row gap-4">
            <Poster src={shown.game.image_url} title={shown.game.title} width={6 * REM} onPress={() => go(gamePath(shown.game.id))} />
            <View className="min-w-0 flex-1 gap-1.5">
              <Text display className="text-title3 text-label">
                {shown.game.title}
              </Text>
              <Text className="text-subhead text-label-2">{registroDateLabel(shown, todayISO())}</Text>
              <Stars rating={shown.rating} />
              <Text className="text-footnote text-label-2">{[shown.status_after && GAME_STATUS_LABELS[shown.status_after], shown.platform].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>
          {shown.review ? <ReviewText key={shown.id} text={shown.review} masked={shown.spoiler} /> : null}
          <Button
            variant="gray"
            block
            icon="gamepad-2"
            title={profileLabels.seeGame}
            onPress={() => {
              onClose();
              go(gamePath(shown.game.id));
            }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

export function useLogDetail(isMine: (entry: DiaryEntry) => boolean) {
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const { edit } = useGameActions();
  const editOwn = ({ game, ...registro }: DiaryEntry) => void edit({ ...game, release_year: game.release_year ?? null, platforms: game.platforms ?? null }, registro);
  return {
    entry,
    show: (next: DiaryEntry) => (isMine(next) ? editOwn(next) : setEntry(next)),
    close: () => setEntry(null),
  };
}
