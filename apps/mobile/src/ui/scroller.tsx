import { useCallback, type ReactElement, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';

const SHELF_FADE = 12;
const SHELF_DRAW_DISTANCE = 900;

interface BaseProps {
  label?: string;
  className?: string;
  contentClassName?: string;
  gap?: number;
}

interface ChildrenProps extends BaseProps {
  children: ReactNode;
  data?: undefined;
}

interface DataProps<T> extends BaseProps {
  data: readonly T[];
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T, index: number) => string;
  children?: undefined;
}

export type HorizontalScrollerProps<T> = ChildrenProps | DataProps<T>;

export function HorizontalScroller<T>(props: HorizontalScrollerProps<T>): ReactElement {
  const { label, className = '-mx-4 grow-0', contentClassName = 'px-4 pb-1', gap = 12 } = props;
  const Separator = useCallback(() => <View style={{ width: gap }} />, [gap]);
  if (props.data) {
    return (
      <FlashList
        horizontal
        accessibilityLabel={label}
        data={props.data}
        renderItem={props.renderItem}
        keyExtractor={props.keyExtractor}
        showsHorizontalScrollIndicator={false}
        fadingEdgeLength={SHELF_FADE}
        ItemSeparatorComponent={Separator}
        drawDistance={SHELF_DRAW_DISTANCE}
        className={className}
        contentContainerClassName={contentClassName}
      />
    );
  }
  return (
    <ScrollView horizontal accessibilityLabel={label} showsHorizontalScrollIndicator={false} fadingEdgeLength={SHELF_FADE} className={className} contentContainerClassName={contentClassName} contentContainerStyle={{ gap }}>
      {props.children}
    </ScrollView>
  );
}
