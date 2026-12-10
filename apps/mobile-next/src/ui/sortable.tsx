import { useMemo, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import type Animated from 'react-native-reanimated';
import type { AnimatedRef } from 'react-native-reanimated';
import SortableLib from 'react-native-sortables';
import { moveItem } from '@clube-do-jogo/domain';
import { haptic, Icon } from './base';
import { useScreenScroll } from './screen';

export interface SortableMove {
  id: string;
  from: number;
  to: number;
}

export interface SortableProps {
  items: readonly string[];
  onOrderChange: (keys: string[], move: SortableMove) => void;
  renderItem: (key: string, index: number) => ReactElement;
  scrollRef?: AnimatedRef<Animated.ScrollView>;
  className?: string;
}

export function Sortable({ items, onOrderChange, renderItem, scrollRef, className = '' }: SortableProps) {
  const [dragging, setDragging] = useState(false);
  const screen = useScreenScroll();
  const scroller = scrollRef ?? screen;
  const data = useMemo(() => [...items], [items]);
  const step = (key: string, dir: -1 | 1) => {
    const from = items.indexOf(key);
    const to = from + dir;
    if (from < 0 || to < 0 || to >= items.length) return;
    haptic.tick();
    onOrderChange(moveItem(items, from, to), { id: key, from, to });
  };
  return (
    <View className={`rounded-card bg-surface-card ${dragging ? 'overflow-visible' : 'overflow-hidden'} ${className}`}>
      <View style={{ marginTop: -StyleSheet.hairlineWidth }}>
        <SortableLib.Grid
          columns={1}
          data={data}
          keyExtractor={(key) => key}
          customHandle
          hapticsEnabled={false}
          overDrag="vertical"
          overflow="visible"
          activeItemScale={1.02}
          activeItemShadowOpacity={0.22}
          inactiveItemOpacity={1}
          dragActivationDelay={0}
          dropAnimationDuration={220}
          activationAnimationDuration={150}
          itemEntering={null}
          itemExiting={null}
          {...(scroller && { scrollableRef: scroller })}
          onDragStart={() => {
            setDragging(true);
            haptic.lift();
          }}
          onOrderChange={() => haptic.tick()}
          onDragEnd={({ data, fromIndex, toIndex }) => {
            setDragging(false);
            if (fromIndex === toIndex) return;
            haptic.light();
            onOrderChange(data, { id: data[toIndex], from: fromIndex, to: toIndex });
          }}
          renderItem={({ item, index }) => (
            <View
              accessible={false}
              accessibilityActions={[
                { name: 'decrement', label: 'Mover para cima' },
                { name: 'increment', label: 'Mover para baixo' },
              ]}
              onAccessibilityAction={(e) => step(item, e.nativeEvent.actionName === 'decrement' ? -1 : 1)}
              className="border-t-hairline border-separator bg-surface-card"
            >
              {renderItem(item, index)}
            </View>
          )}
        />
      </View>
    </View>
  );
}

export function SortableGrip({ label }: { label: string }) {
  return (
    <SortableLib.Handle>
      <View accessibilityRole="adjustable" accessibilityLabel={label} className="-my-2 -mr-3 h-12 w-11 items-center justify-center">
        <Icon name="grip-vertical" size={19} color="label-3" />
      </View>
    </SortableLib.Handle>
  );
}
