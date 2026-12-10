import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { View, type TextStyle } from 'react-native';
import { REM, useRadius } from '@/theme';
import { cssPixels, emPixels, fontFamily, useFill, useThemeTokens } from '@/theme/surfaces';
import { Icon, Press, Text } from './base';
import type { MenuItems } from './overlayStore';
import { Surface } from './paint';
import { useInSheet } from './sheet';

export function Card({ children, className = '', panel }: { children: ReactNode; className?: string; panel?: boolean }) {
  const token = useThemeTokens();
  const card = useFill('surface-card');
  const panelFill = useFill('panel-fill');
  const paper = useFill('panel-paper');
  const themeRadius = useRadius('card');
  const fill = panel ? (panelFill ?? paper ?? card) : card;
  const painted = fill && typeof fill !== 'string';
  const edge = token('panel-edge');
  const border = panel ? (token('panel-border') ?? (edge ? `1px solid ${edge}` : token('main-card-border'))) : token('main-card-border');
  const radius = panel ? (cssPixels(token('panel-radius')) ?? themeRadius) : themeRadius;
  return (
    <Surface
      fill={painted ? fill : undefined}
      shadow={(panel ? token('panel-shadow') : undefined) ?? token('main-card-shadow') ?? token('card-shadow')}
      border={border}
      radius={radius}
      className={`overflow-hidden ${painted ? '' : 'bg-surface-card'} ${className}`}
      style={!painted && typeof fill === 'string' ? { backgroundColor: fill } : undefined}
    >
      {children}
    </Surface>
  );
}

const SUBHEAD = 0.875 * REM;
const CASES: Record<string, TextStyle['textTransform']> = { uppercase: 'uppercase', lowercase: 'lowercase', none: 'none' };

function useListTitleStyle(): TextStyle {
  const token = useThemeTokens();
  const size = cssPixels(token('list-title-size')) ?? SUBHEAD;
  const weight = token('list-title-weight');
  const style: TextStyle = {
    color: token('list-title-color'),
    fontFamily: fontFamily(token('list-title-font')),
    fontSize: size,
    fontWeight: weight === '600' || weight === '700' ? weight : undefined,
    letterSpacing: emPixels(token('list-title-tracking'), size),
    textTransform: CASES[token('list-title-case') ?? ''],
    fontVariant: token('list-title-variant') === 'small-caps' ? ['small-caps'] : undefined,
  };
  return Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined));
}

export function ListTitle({ children, aside, flush }: { children: ReactNode; aside?: ReactNode; flush?: boolean }) {
  const style = useListTitleStyle();
  return (
    <View className={`mb-1.5 min-h-6 flex-row items-end justify-between gap-3 ${flush ? 'pr-4' : 'px-4'}`}>
      <Text accessibilityRole="header" className="text-subhead font-semibold text-label-2" style={style}>
        {children}
      </Text>
      {aside}
    </View>
  );
}

function separated(rows: ReturnType<typeof Children.toArray>) {
  return rows.map((row, i) => (
    <Fragment key={isValidElement(row) ? (row.key ?? i) : i}>
      {i > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
      {row}
    </Fragment>
  ));
}

export function ListSection({ title, aside, footer, children, bleed, className = '' }: { title?: string; aside?: ReactNode; footer?: ReactNode; children: ReactNode; bleed?: boolean; className?: string }) {
  const rows = Children.toArray(children).filter(isValidElement);
  const inSheet = useInSheet();
  const flat = bleed ?? inSheet;
  return (
    <View className={`min-w-0 ${className}`}>
      {title || aside ? <ListTitle aside={aside} flush={inSheet}>{title}</ListTitle> : null}
      {flat ? (
        <View className={`border-y-hairline border-separator ${inSheet ? '-mx-4' : ''}`}>{separated(rows)}</View>
      ) : (
        <Card>{separated(rows)}</Card>
      )}
      {footer ? <Text className={`mt-1.5 text-footnote text-label-3 ${inSheet ? 'pr-4' : 'px-4'}`}>{footer}</Text> : null}
    </View>
  );
}

export interface ListRowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  subtitleLines?: number;
  trailing?: ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  selected?: boolean;
  onPress?: () => void;
  menu?: MenuItems;
  className?: string;
}

export function ListRow({ leading, title, subtitle, subtitleLines = 1, trailing, chevron, destructive, selected, onPress, menu, className = '' }: ListRowProps) {
  const content = (
    <>
      {leading ? <View className="shrink-0 flex-row items-center">{leading}</View> : null}
      <View className="min-w-0 flex-1 py-2.5">
        <Text numberOfLines={1} className={`text-body ${destructive ? 'text-sys-red' : 'text-label'}`}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={subtitleLines} className="mt-0.5 text-subhead text-label-2">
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
