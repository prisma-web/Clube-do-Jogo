import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

type Props = Record<string, unknown> & { children?: React.ReactNode };
type Message = { id: string; user_id: string; body: string; created_at: string; reactions: { emoji: string; count: number; mine: boolean }[] };

const calls: string[] = [];
const seen = { bubble: null as Props | null, composer: null as Props | null, sheet: null as Props | null, list: null as Props | null, buttons: new Map<string, () => void>() };
const keyboardShown = new Set<() => void>();
const message: Message = { id: 'm1', user_id: 'me', body: 'oi', created_at: '2026-12-23T12:00:00Z', reactions: [] };

const pass = ({ children }: Props) => React.createElement(React.Fragment, null, children);
const none = () => null;
const pressable = ({ label, title, onPress, children }: Props) => {
  seen.buttons.set(String(label ?? title), onPress as () => void);
  return React.createElement(React.Fragment, null, children);
};
const src = (path: string) => `../../apps/mobile/src/${path}`;

mock.module('react-native', {
  namedExports: {
    View: pass,
    Keyboard: {
      dismiss: () => void calls.push('keyboard dismissed'),
      addListener: (event: string, listener: () => void) => {
        if (event === 'keyboardDidShow') keyboardShown.add(listener);
        return { remove: () => void keyboardShown.delete(listener) };
      },
    },
  },
});
mock.module('@shopify/flash-list', {
  namedExports: {
    FlashList: ({ data, renderItem, ...props }: Props & { data: { key: string }[]; renderItem: (row: { item: unknown }) => React.ReactNode }) => {
      seen.list = props;
      React.useImperativeHandle(props.ref as React.Ref<unknown>, () => ({ scrollToEnd: () => void calls.push('list at its end') }));
      return data.map((item) => React.createElement(React.Fragment, { key: item.key }, renderItem({ item })));
    },
  },
});
mock.module('expo-clipboard', { namedExports: { setStringAsync: async () => true } });
mock.module('react-native-keyboard-controller', { namedExports: { KeyboardChatScrollView: pass, KeyboardStickyView: pass } });
mock.module('react-native-safe-area-context', { namedExports: { useSafeAreaInsets: () => ({ bottom: 34 }) } });
mock.module('@clube-do-jogo/client', {
  namedExports: {
    useClubMembers: () => ({ data: [] }),
    useThread: () => ({
      state: { messages: [message], nextBefore: null, level: 'all', levelCustom: false, clubDefault: 'all' },
      query: { isError: false },
      react: async (target: Message, emoji: string) => void calls.push(`reacted ${emoji} to ${target.id}`),
    }),
  },
});
mock.module(src('boot/app-provider.tsx'), { namedExports: { useApp: () => ({ userId: 'me', profile: null, isAdmin: false }) } });
mock.module(src('ui/base.tsx'), { namedExports: { haptic: { lift: none, tick: none }, Icon: none, Press: pressable, Text: none } });
mock.module(src('ui/page-entry.tsx'), { namedExports: { BodyGate: pass } });
mock.module(src('ui/button.tsx'), { namedExports: { Button: none } });
mock.module(src('ui/feedback.tsx'), { namedExports: { EmptyState: none, Skeleton: none, useReveal: () => ({ holding: false, hold: none }) } });
mock.module(src('ui/list.tsx'), { namedExports: { ListRow: pressable, ListSection: pass } });
mock.module(src('ui/overlayStore.ts'), { namedExports: { confirm: async () => false, toast: none } });
mock.module(src('ui/sheet.tsx'), {
  namedExports: {
    Sheet: (props: Props) => {
      if (props.open && !seen.sheet?.open) calls.push('sheet opened');
      seen.sheet = props;
      return props.open ? React.createElement(React.Fragment, null, props.children) : null;
    },
  },
});
mock.module(src('areas/club/conversation/Composer.tsx'), { namedExports: { Composer: (props: Props) => ((seen.composer = props), null) } });
mock.module(src('areas/club/conversation/MessageBubble.tsx'), { namedExports: { MessageBubble: (props: Props) => ((seen.bubble = props), null) } });

const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null };
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: { document: doc, HTMLIFrameElement: class {}, event: undefined } });

async function openConversation() {
  calls.length = 0;
  const { Conversation } = await import('../../apps/mobile/src/areas/club/conversation/Conversation');
  const root = createRoot({ nodeType: 1, tagName: 'DIV', ownerDocument: doc, addEventListener() {}, removeEventListener() {} } as unknown as Element);
  await act(async () => root.render(React.createElement(Conversation, { kind: 'cycle', threadId: 't1', header: () => null })));
  const press = (label: string) => act(async () => {
    const onPress = seen.buttons.get(label);
    assert.ok(onPress, `no button "${label}"`);
    onPress();
  });
  return {
    press,
    hold: () => act(async () => (seen.bubble?.actions as { onOpen(message: Message): void }).onOpen(message)),
    scrolledFromEnd: (distance: number) => act(async () => (seen.list?.onScroll as (event: unknown) => void)({ nativeEvent: { contentOffset: { y: 0 }, contentSize: { height: 800 + distance }, layoutMeasurement: { height: 800 } } })),
    showKeyboard: () => act(async () => keyboardShown.forEach((listener) => listener())),
    composerFocus: () => seen.composer?.focusSignal,
    close: () => act(async () => root.unmount()),
  };
}

test('holding a message puts the keyboard away before the sheet, and reacting does not bring it back', async (t) => {
  const conversation = await openConversation();
  t.after(conversation.close);
  const focus = conversation.composerFocus();
  await conversation.hold();
  await conversation.press('Reagir com 👍');
  assert.deepEqual(calls, ['keyboard dismissed', 'sheet opened', 'reacted 👍 to m1']);
  assert.equal(seen.sheet?.open, false);
  assert.equal(conversation.composerFocus(), focus);
});

test('replying from the sheet still brings the keyboard back to the composer', async (t) => {
  const conversation = await openConversation();
  t.after(conversation.close);
  const focus = Number(conversation.composerFocus());
  await conversation.hold();
  await conversation.press('Responder');
  assert.equal(conversation.composerFocus(), focus + 1);
  assert.equal((seen.composer?.replyTo as Message).id, 'm1');
});

test('the keyboard keeps the newest message in view for whoever is at the end, and leaves an older position alone', async (t) => {
  const conversation = await openConversation();
  t.after(conversation.close);
  await conversation.scrolledFromEnd(52);
  await conversation.showKeyboard();
  assert.deepEqual(calls, ['list at its end']);
  await conversation.scrolledFromEnd(900);
  await conversation.showKeyboard();
  assert.deepEqual(calls, ['list at its end']);
});
