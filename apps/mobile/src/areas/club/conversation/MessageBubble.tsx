import { createContext, memo, useContext, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { MESSAGE_MAX_LENGTH, parseMentions } from '@clube-do-jogo/domain/mentions';
import { formatLocalClock, isPendingMessage, maskSpoiler, spoilerTagLabel, spoilerVeilLabel, type SpoilerVisibility, type ThreadMessage, linkPath } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { REM, useColor } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Avatar } from '@/ui/media';
import { alpha, mix } from '../../voting/tone';
import { bounded, FEW_MAX } from '@/ui/bounded';
import { RollingNumber } from '@/ui/rolling-number';

const TIME_ESTIMATE = 2.5 * REM;
const TimeRoom = createContext(TIME_ESTIMATE);

export function TimeTail() {
  const room = useContext(TimeRoom);
  return <View style={{ width: room + 8, height: 1 }} />;
}

export interface BubbleActions {
  onOpen: (message: ThreadMessage) => void;
  onReact: (message: ThreadMessage, emoji: string) => void;
  onJump: (id: string) => void;
  onReveal: (id: string) => void;
}

function Body({ message, myId }: { message: ThreadMessage; myId: string }) {
  const accent = useColor('accent');
  const soft = useColor('accent-soft');
  return (
    <>
      {bounded(parseMentions(message.body, message.mentioned_user_ids), MESSAGE_MAX_LENGTH).map((segment, index) =>
        segment.type === 'mention' && segment.active ? (
          <Text
            key={index}
            accessibilityRole="link"
            onPress={() => go(linkPath('perfil', segment))}
            className="font-medium text-accent-text"
            style={{ backgroundColor: segment.id === myId ? alpha(accent, 0.34) : soft }}
          >
            {segment.text}
          </Text>
        ) : (
          <Text key={index}>{segment.text}</Text>
        ),
      )}
    </>
  );
}

export function MessageQuote({ parent, myId, inCard = false, mine = false, onJump }: {
  parent: NonNullable<ThreadMessage['parent']>;
  myId?: string | null;
  inCard?: boolean;
  mine?: boolean;
  onJump?: (id: string) => void;
}) {
  const content = (
    <>
      <Text numberOfLines={1} className="text-footnote font-medium text-accent-text">
        {parent.user_id === myId ? 'Você' : parent.name}
      </Text>
      <Text numberOfLines={inCard ? 1 : 2} className="text-footnote">
        {parent.deleted ? 'Mensagem apagada' : parent.preview}
      </Text>
    </>
  );
  const className = `mb-1.5 mt-0.5 rounded-[10px] px-2.5 py-1.5 ${inCard && !mine ? 'bg-fill-2' : 'bg-fill-3'}`;
  if (!onJump) return <View className={className}>{content}</View>;
  return (
    <Press feedback="none" label={`Ir para a mensagem de ${parent.name}`} onPress={() => onJump(parent.id)} className={className}>
      {content}
    </Press>
  );
}

export function MessageFrame({ mine, first, inCard = false, author, time, timeLabel, edited = false, pending = false, highlighted = false, children }: {
  mine: boolean;
  first: boolean;
  inCard?: boolean;
  author: ThreadMessage['author'];
  time: string;
  timeLabel?: string;
  edited?: boolean;
  pending?: boolean;
  highlighted?: boolean;
  children: React.ReactNode;
}) {
  const [bubbleMine, theirs, quote, accent] = [useColor('bubble-mine'), useColor('bg-2'), useColor('fill-3'), useColor('accent')];
  const [room, setRoom] = useState(TIME_ESTIMATE);
  const measured = (event: LayoutChangeEvent) => setRoom(Math.ceil(event.nativeEvent.layout.width));
  const corner = first ? (mine ? { borderTopRightRadius: 4 } : { borderTopLeftRadius: 4 }) : null;
  return (
    <View
      className="min-w-0 rounded-[18px] px-3 py-2"
      style={[{ backgroundColor: mine ? bubbleMine : inCard ? quote : theirs, borderCurve: 'continuous' }, corner, highlighted ? { boxShadow: `inset 0 0 0 2px ${accent}` } : null]}
    >
      {first && !mine ? (
        <Text numberOfLines={1} onPress={() => go(linkPath('perfil', author))} className="text-footnote font-semibold text-accent-text">
          {author.name}
        </Text>
      ) : null}
      <TimeRoom.Provider value={room}>{children}</TimeRoom.Provider>
      <View onLayout={measured} className="absolute bottom-2 right-3 flex-row items-center gap-1">
        {edited ? <Text className="text-caption2 text-label-2">editada</Text> : null}
        {pending ? (
          <View accessible accessibilityLabel="Enviando">
            <Icon name="clock-3" size={12} color="label-2" />
          </View>
        ) : (
          <Text className="text-caption2 tabular text-label-2">{timeLabel ?? formatLocalClock(time)}</Text>
        )}
      </View>
    </View>
  );
}

export function MessageRow({ mine, first, author, children }: { mine: boolean; first: boolean; author: ThreadMessage['author']; children: React.ReactNode }) {
  return (
    <View className={`min-w-0 flex-row items-start gap-2 ${mine ? 'flex-row-reverse' : ''} ${first ? 'mt-3' : 'mt-0.5'}`}>
      {!mine ? <View className="w-8 shrink-0">{first ? <Avatar src={author.avatar_url} crop={author.avatar_crop} name={author.name} size={32} /> : null}</View> : null}
      {children}
    </View>
  );
}

export const MessageBubble = memo(function MessageBubble({ message, myId, first, canWrite, highlighted, spoiler, actions }: {
  message: ThreadMessage;
  myId: string;
  first: boolean;
  canWrite: boolean;
  highlighted: boolean;
  spoiler: SpoilerVisibility;
  actions: BubbleActions;
}) {
  const [accent, card, label] = [useColor('accent'), useColor('bg-2'), useColor('label')];
  const bg = useColor('bg');
  const mine = message.user_id === myId;
  const pending = isPendingMessage(message);
  const deleted = !!message.deleted_at;
  const interactive = !pending && !deleted;
  return (
    <MessageRow mine={mine} first={first} author={message.author}>
      <View className={`min-w-0 max-w-[80%] ${mine ? 'items-end' : 'items-start'}`}>
        <Press
          feedback="none"
          disabled={!interactive}
          label={`Mensagem de ${mine ? 'você' : message.author.name}`}
          accessibilityHint="Toque para reagir, responder ou copiar."
          onPress={() => actions.onOpen(message)}
          onLongPress={() => actions.onOpen(message)}
        >
          <MessageFrame mine={mine} first={first} author={message.author} time={message.created_at} edited={!!message.edited_at && !deleted} pending={pending} highlighted={highlighted}>
            {message.parent && !deleted ? <MessageQuote parent={message.parent} myId={myId} mine={mine} onJump={actions.onJump} /> : null}
            {deleted ? (
              <Text className="text-callout italic text-label-2">
                Mensagem apagada
                <TimeTail />
              </Text>
            ) : spoiler === 'hidden' ? (
              <Press feedback="none" label={spoilerVeilLabel(message.spoiler_hint ?? null)} onPress={() => actions.onReveal(message.id)}>
                <Text className="text-footnote font-semibold text-accent-text">{spoilerVeilLabel(message.spoiler_hint ?? null)}</Text>
                <Text accessibilityElementsHidden importantForAccessibility="no" className="mt-0.5 text-body opacity-40">
                  {maskSpoiler(message.body)}
                  <TimeTail />
                </Text>
              </Press>
            ) : (
              <Text className="text-body">
                {spoiler === 'revealed' ? <Text className="text-caption font-semibold text-label-2">{`${spoilerTagLabel(message.spoiler_hint ?? null)}\n`}</Text> : null}
                <Body message={message} myId={myId} />
                <TimeTail />
              </Text>
            )}
          </MessageFrame>
        </Press>
        {message.reactions.length > 0 ? (
          <View className="z-10 -mt-1.5 mb-1 flex-row flex-wrap gap-1 self-start px-2">
            {bounded(message.reactions, FEW_MAX).map((reaction) => (
              <Press
                key={reaction.emoji}
                feedback="scale"
                disabled={!canWrite || pending}
                accessibilityState={{ selected: reaction.mine }}
                label={`${reaction.emoji} ${reaction.count} ${reaction.count === 1 ? 'reação' : 'reações'}${reaction.mine ? ', você reagiu' : ''}`}
                onPress={() => actions.onReact(message, reaction.emoji)}
                className="h-7 flex-row items-center gap-1 rounded-button px-2"
                style={{ backgroundColor: reaction.mine ? mix(accent, card, 0.4) : mix(label, card, 0.13), boxShadow: `0 0 0 2px ${bg}` }}
              >
                <Text className="text-footnote" style={{ lineHeight: 16 }}>
                  {reaction.emoji}
                </Text>
                <RollingNumber value={reaction.count} className={`text-caption ${reaction.mine ? 'font-semibold' : 'text-label-2'}`} />
              </Press>
            ))}
          </View>
        ) : null}
      </View>
    </MessageRow>
  );
});
