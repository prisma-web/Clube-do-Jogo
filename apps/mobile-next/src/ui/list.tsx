import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { View } from 'react-native';
import { Icon, Press, Text } from './base';
import type { MenuItems } from './overlayStore';
import { useInSheet } from './sheet';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`overflow-hidden rounded-card bg-surface-card ${className}`}>{children}</View>;
}

export function ListTitle({ children, aside, flush }: { children: ReactNode; aside?: ReactNode; flush?: boolean }) {
  return (
    <View className={`mb-1.5 min-h-6 flex-row items-end justify-between gap-3 ${flush ? 'pr-4' : 'px-4'}`}>
      <Text accessibilityRole="header" className="text-subhead font-semibold text-label-2">
        {children}
      </Text>
      {aside}
    </View>
  );
}

export function ListSection({ title, aside, footer, children, bleed, className = '' }: { title?: string; aside?: ReactNode; footer?: ReactNode; children: ReactNode; bleed?: boolean; className?: string }) {
  const rows = Children.toArray(children).filter(isValidElement);
  const inSheet = useInSheet();
  const flat = bleed ?? inSheet;
  return (
    <View className={`min-w-0 ${className}`}>
      {title || aside ? <ListTitle aside={aside} flush={inSheet}>{title}</ListTitle> : null}
      <View className={flat ? `border-y-hairline border-separator ${inSheet ? '-mx-4' : ''}` : 'overflow-hidden rounded-card bg-surface-card'}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? <Text className={`mt-1.5 text-footnote text-label-3 ${inSheet ? 'pr-4' : 'px-4'}`}>{footer}</Text> : null}
    </View>
  );
}

export interface ListRowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  selected?: boolean;
  onPress?: () => void;
  menu?: MenuItems;
  className?: string;
}

export function ListRow({ leading, title, subtitle, trailing, chevron, destructive, selected, onPress, menu, className = '' }: ListRowProps) {
  const content = (
    <>
      {leading ? <View className="shrink-0 flex-row items-center">{leading}</View> : null}
      <View className="min-w-0 flex-1 py-2.5">
        <Text numberOfLines={1} className={`text-body ${destructive ? 'text-sys-red' : 'text-label'}`}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} className="mt-0.5 text-subhead text-label-2">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {typeof trailing === 'string' ? <Text className="shrink-0 text-body text-label-2">{trailing}</Text> : trailing ? <View className="shrink-0 flex-row items-center gap-2">{trailing}</View> : null}
      {(chevron ?? !!onPress) ? <Icon name="chevron-right" size={16} color="label-4" /> : null}
    </>
  );
  const base = `min-h-11 flex-row items-center gap-3 px-4 ${className}`;
  if (!onPress && !menu) return <View className={base}>{content}</View>;
  return (
    <Press feedback="row" onPress={onPress} menu={menu} accessibilityState={selected === undefined ? undefined : { selected }} className={base}>
      {content}
    </Press>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View className="min-h-8 flex-row items-center justify-between gap-3">
      <Text accessibilityRole="header" display numberOfLines={1} className="min-w-0 shrink text-title3">
        {title}
      </Text>
      {action}
    </View>
  );
}
