import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { haptic, type IconName } from './base';
import { Segmented } from './controls';

export interface PageTab<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  content: ReactNode;
}

export function PageTabs<T extends string>({ tabs, value, onChange, label }: { tabs: readonly PageTab<T>[]; value: T; onChange: (value: T) => void; label: string }) {
  const pager = useRef<PagerView>(null);
  const index = Math.max(0, tabs.findIndex((tab) => tab.value === value));
  const shown = useRef(index);
  const [heights, setHeights] = useState<number[]>([]);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (shown.current === index) return;
    shown.current = index;
    setMoving(true);
    pager.current?.setPage(index);
  }, [index]);
  const measured = heights.filter((height) => height > 0);
  const tallest = measured.length ? Math.max(...measured) : 0;
  const height = moving ? tallest : (heights[index] ?? tallest);
  return (
    <View className="gap-5">
      <Segmented
        block
        label={label}
        value={value}
        options={tabs.map(({ value: option, label: text, icon }) => ({ value: option, label: text, icon }))}
        onChange={(next) => {
          const target = tabs.findIndex((tab) => tab.value === next);
          if (target < 0 || target === index) return;
          shown.current = target;
          setMoving(true);
          pager.current?.setPage(target);
          onChange(next);
        }}
      />
      <PagerView
        ref={pager}
        initialPage={index}
        style={{ height: height || 1 }}
        onPageScrollStateChanged={(event) => setMoving(event.nativeEvent.pageScrollState !== 'idle')}
        onPageSelected={(event) => {
          const position = event.nativeEvent.position;
          const tab = tabs[position];
          shown.current = position;
          if (tab && tab.value !== value) {
            haptic.tick();
            onChange(tab.value);
          }
        }}
      >
        {tabs.map((tab, i) => (
          <View key={tab.value} collapsable={false}>
            <View
              onLayout={(event) => {
                const next = Math.ceil(event.nativeEvent.layout.height);
                setHeights((current) => (current[i] === next ? current : Object.assign([...current], { [i]: next })));
              }}
            >
              {tab.content}
            </View>
          </View>
        ))}
      </PagerView>
    </View>
  );
}
