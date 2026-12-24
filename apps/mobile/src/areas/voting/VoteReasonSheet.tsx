import { useState } from 'react';
import { View } from 'react-native';
import { VOTE_REASON_TEXT_MAX, voteReasonAnswer, voteReasonLabels, voteReasonNeedsText, voteReasonOrder, type VoteReason } from '@clube-do-jogo/domain';
import { haptic, Icon, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { TextArea } from '@/ui/fields';
import { ListRow, ListSection } from '@/ui/list';
import { Sheet } from '@/ui/sheet';
import { bounded, FEW_MAX } from '@/ui/bounded';

const REASON_ICONS: Record<VoteReason, IconName> = {
  played_before: 'rotate-ccw',
  played_similar: 'copy',
  too_long: 'hourglass',
  not_interested: 'circle-slash',
  cannot_run: 'monitor-x',
  too_expensive: 'tag',
  other: 'text-cursor-input',
};

export const VOTE_REASON_TITLE = 'Por que você não jogaria?';

function ReasonForm({ initialReason, initialText, onConfirm }: { initialReason?: VoteReason | null; initialText?: string | null; onConfirm: (reason: VoteReason, text: string | null) => void }) {
  const [reason, setReason] = useState<VoteReason | null>(initialReason ?? null);
  const [text, setText] = useState(initialText ?? '');
  const answer = reason && voteReasonNeedsText(reason) ? voteReasonAnswer(reason, text) : null;
  const pick = (value: VoteReason) => {
    haptic.tick();
    setReason(value);
    if (!voteReasonNeedsText(value)) onConfirm(value, null);
  };
  return (
    <View className="gap-4 px-4 pb-4 pt-1">
      <ListSection footer="O clube vê o motivo ao abrir as escolhas do jogo.">
        {bounded(voteReasonOrder, FEW_MAX).map((value) => (
          <ListRow
            key={value}
            leading={<Icon name={REASON_ICONS[value]} size={20} />}
            title={voteReasonLabels[value]}
            selected={reason === value}
            chevron={false}
            trailing={reason === value ? <Icon name="check" size={20} color="accent-text" /> : undefined}
            onPress={() => pick(value)}
          />
        ))}
      </ListSection>
      {reason && voteReasonNeedsText(reason) ? (
        <>
          <TextArea label="Conte o motivo" autoFocus maxLength={VOTE_REASON_TEXT_MAX} value={text} onChangeText={setText} hint={`${text.length}/${VOTE_REASON_TEXT_MAX}`} />
          <Button block size="lg" variant="destructive" title="Enviar" disabled={!answer} onPress={() => answer && onConfirm(answer.reason, answer.text)} />
        </>
      ) : null}
    </View>
  );
}

export function VoteReasonSheet({ open, initialReason, initialText, onClose, onConfirm }: {
  open: boolean;
  initialReason?: VoteReason | null;
  initialText?: string | null;
  onClose: () => void;
  onConfirm: (reason: VoteReason, text: string | null) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={VOTE_REASON_TITLE}>
      {open ? <ReasonForm key={`${initialReason ?? 'new'}:${initialText ?? ''}`} initialReason={initialReason} initialText={initialText} onConfirm={onConfirm} /> : null}
    </Sheet>
  );
}
