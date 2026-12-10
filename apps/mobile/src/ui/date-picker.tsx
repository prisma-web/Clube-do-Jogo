import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  addMonths,
  calendarBounds,
  calendarWeekdays,
  calendarWeeks,
  clampDate,
  dateShortcuts,
  formatCalendarMonth,
  formatLongDate,
  formatMonth,
  formatPickerDate,
  monthStart,
  todayISODate,
  type ISODate,
} from '@clube-do-jogo/domain';
import { REM, useRadius } from '@/theme';
import { timing } from '@/theme/motion';
import { haptic, Icon, Press, Text, type IconName } from './base';
import { useButtonFill } from './button';
import { Paint } from './paint';
import { Popover } from './popover';

export type { ISODate };

const PANEL = 18.5 * REM;
const DAY_ROW = 2.75 * REM;
const YEAR_ROW = 3 * REM;
const FIRST_YEAR = 1970;
const WEEKDAYS = calendarWeekdays();

function usePanelWidth() {
  const { width } = useWindowDimensions();
  return Math.min(PANEL, width - 24);
}

function Step({ icon, label, disabled, onPress, size = 44 }: { icon: IconName; label: string; disabled?: boolean; onPress: () => void; size?: number }) {
  return (
    <Press feedback="scale" label={label} disabled={disabled} onPress={onPress} className="items-center justify-center rounded-full" style={{ width: size, height: size }}>
      <Icon name={icon} size={20} strokeWidth={2.4} color={disabled ? 'label-4' : 'accent-text'} />
    </Press>
  );
}

function Cell({ label, selected, disabled, today, faded, round, onPress, spoken }: { label: string; selected: boolean; disabled?: boolean; today?: boolean; faded?: boolean; round?: boolean; onPress?: () => void; spoken?: string }) {
  const fill = useButtonFill();
  const radius = useRadius('button');
  const tone = disabled ? 'text-label-4' : selected ? 'font-semibold' : today ? 'font-semibold text-accent-text' : faded ? 'text-label-3' : '';
  const body = (
    <View className={`items-center justify-center ${round ? 'size-10 rounded-full' : 'h-11 rounded-button'} ${selected && !fill.fill ? 'bg-accent' : ''}`}>
      {selected && fill.fill ? <Paint fill={fill.fill} radius={round ? 999 : radius} /> : null}
      <Text className={`tabular text-body ${tone}`} style={selected ? { color: fill.ink } : undefined}>
        {label}
      </Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Press feedback="scale" label={spoken ?? label} disabled={disabled} accessibilityState={{ selected, disabled: !!disabled }} onPress={onPress}>
      {body}
    </Press>
  );
}

function MonthGrid({ month, value, today, min, max, onPick, live }: { month: ISODate; value: ISODate | null; today: ISODate; min?: ISODate; max?: ISODate; onPick: (day: ISODate) => void; live: boolean }) {
  const weeks = calendarWeeks(month);
  return (
    <View accessibilityElementsHidden={!live} importantForAccessibility={live ? 'auto' : 'no-hide-descendants'}>
      {weeks.map((week) => (
        <View key={week[0]} className="flex-row">
          {week.map((day) => {
            const out = Boolean((min && day < min) || (max && day > max));
            return (
              <View key={day} className="flex-1 items-center py-0.5">
                <Cell
                  round
                  label={String(Number(day.slice(8)))}
                  spoken={formatLongDate(day)}
                  selected={day === value}
                  today={day === today}
                  faded={day.slice(0, 7) !== month.slice(0, 7)}
                  disabled={out}
                  onPress={live && !out ? () => onPick(day) : undefined}
                />
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function Calendar({ value, onPick, min, max }: { value: ISODate | null; onPick: (day: ISODate) => void; min?: ISODate; max?: ISODate }) {
  const [today] = useState(todayISODate);
  const [base] = useState(() => monthStart(clampDate(value || today, min, max)));
  const [month, setMonth] = useState(base);
  const W = usePanelWidth() - 16;
  const index = (m: ISODate) => (Number(m.slice(0, 4)) - Number(base.slice(0, 4))) * 12 + Number(m.slice(5, 7)) - Number(base.slice(5, 7));
  const at = index(month);
  const offset = useSharedValue(-at * W);
  const { canBack, canForward } = calendarBounds(month, min, max);
  const go = (delta: number) => {
    const next = monthStart(addMonths(month, delta));
    haptic.tick();
    setMonth(next);
    offset.set(withTiming(-index(next) * W, timing.glide));
  };
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      const blocked = (e.translationX > 0 && !canBack) || (e.translationX < 0 && !canForward);
      offset.set(-at * W + (blocked ? e.translationX / 4 : e.translationX));
    },
    onDeactivate: (e) => {
      const dir = e.translationX < -W / 4 || e.velocityX < -600 ? 1 : e.translationX > W / 4 || e.velocityX > 600 ? -1 : 0;
      if ((dir === 1 && canForward) || (dir === -1 && canBack)) scheduleOnRN(go, dir);
      else offset.set(withTiming(-at * W, timing.open));
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  const shown = [at - 1, at, at + 1].map((i) => ({ i, m: monthStart(addMonths(base, i)) }));
  return (
    <View className="p-2" style={{ width: W + 16 }}>
      <View className="flex-row items-center justify-between gap-1 pb-1">
        <Step icon="chevron-left" label="Mês anterior" size={40} disabled={!canBack} onPress={() => go(-1)} />
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" className="text-headline">
          {formatCalendarMonth(month)}
        </Text>
        <Step icon="chevron-right" label="Próximo mês" size={40} disabled={!canForward} onPress={() => go(1)} />
      </View>
      <View className="flex-row">
        {WEEKDAYS.map((d) => (
          <View key={d.long} accessibilityLabel={d.long} className="h-7 flex-1 items-center justify-center">
            <Text className="text-caption text-label-2">{d.narrow}</Text>
          </View>
        ))}
      </View>
      <GestureDetector gesture={pan}>
        <View collapsable={false} className="overflow-hidden" style={{ width: W, height: 6 * DAY_ROW }}>
          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, height: 6 * DAY_ROW }, slide]}>
            {shown.map(({ i, m }) => (
              <View key={m} style={{ position: 'absolute', left: i * W, width: W }}>
                <MonthGrid month={m} value={value} today={today} min={min} max={max} onPick={onPick} live={i === at} />
              </View>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

export interface PickerProps {
  value: ISODate;
  today: ISODate;
  onPick: (date: ISODate) => void;
}

export function MonthPicker({ value, today, onPick }: PickerProps) {
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const W = usePanelWidth();
  return (
    <View className="p-2" style={{ width: W }}>
      <View className="flex-row items-center justify-between">
        <Step icon="chevron-left" label="Ano anterior" disabled={year <= FIRST_YEAR} onPress={() => setYear(year - 1)} />
        <Text accessibilityLiveRegion="polite" className="tabular text-headline">
          {year}
        </Text>
        <Step icon="chevron-right" label="Próximo ano" disabled={year >= Number(today.slice(0, 4))} onPress={() => setYear(year + 1)} />
      </View>
      <View className="flex-row flex-wrap">
        {Array.from({ length: 12 }, (_, i) => {
          const month = `${year}-${String(i + 1).padStart(2, '0')}`;
          return (
            <View key={month} className="w-1/3 p-0.5">
              <Cell label={formatMonth(month, { includeYear: false }).slice(0, 3)} spoken={formatMonth(month, { capitalize: false })} selected={month === value.slice(0, 7)} disabled={month > today.slice(0, 7)} onPress={() => onPick(`${month}-01`)} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function YearPicker({ value, today, onPick }: PickerProps) {
  const last = Number(today.slice(0, 4));
  const W = usePanelWidth();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const years = Array.from({ length: last - FIRST_YEAR + 1 }, (_, i) => String(last - i));
  const row = Math.floor(years.indexOf(value.slice(0, 4)) / 4);
  return (
    <ScrollView
      ref={list}
      style={{ width: W, maxHeight: 16 * REM }}
      contentContainerClassName="flex-row flex-wrap p-2"
      showsVerticalScrollIndicator={false}
      onLayout={(e) => row > 0 && list.current?.scrollTo({ y: Math.max(0, 8 + row * YEAR_ROW - (e.nativeEvent.layout.height - YEAR_ROW) / 2), animated: false })}
    >
      {years.map((year) => (
        <View key={year} className="w-1/4 p-0.5">
          <Cell label={year} selected={year === value.slice(0, 4)} onPress={() => onPick(`${year}-01-01`)} />
        </View>
      ))}
    </ScrollView>
  );
}

export function CalendarPanel({ value, onChange, min, max, onClose }: { value: ISODate | null; onChange: (value: ISODate) => void; min?: ISODate; max?: ISODate; onClose: () => void }) {
  const [today] = useState(todayISODate);
  const pick = (day: ISODate) => {
    onChange(day);
    onClose();
  };
  const quick = dateShortcuts(today, min, max);
  return (
    <View>
      <Calendar value={value} onPick={pick} min={min} max={max} />
      {quick.length ? (
        <View className="flex-row gap-2 px-3 pb-3">
          {quick.map(([label, day]) => (
            <Press key={label} label={label} accessibilityState={{ selected: day === value }} onPress={() => pick(day)} className={`h-8 justify-center rounded-button px-3.5 ${day === value ? 'bg-accent-soft' : 'bg-fill-3'}`}>
              <Text className={`text-subhead font-medium ${day === value ? 'text-accent-text' : ''}`}>{label}</Text>
            </Press>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function DatePicker({ value, onChange, label, min, max, variant = 'row', disabled, className = '' }: { value: ISODate; onChange: (value: ISODate) => void; label: string; min?: ISODate; max?: ISODate; variant?: 'row' | 'field'; disabled?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const shown = formatPickerDate(value);
  return (
    <Popover open={open} onOpenChange={setOpen} label="Calendário" content={<CalendarPanel value={value || null} onChange={onChange} min={min} max={max} onClose={() => setOpen(false)} />} className={`${variant === 'field' ? 'self-stretch' : 'self-start'} ${className}`}>
      <Press
        feedback="none"
        disabled={disabled}
        label={`${label}: ${value ? formatLongDate(value) : 'escolher data'}`}
        accessibilityState={{ expanded: open, disabled: !!disabled }}
        onPress={() => setOpen(!open)}
        className={`flex-row items-center gap-2 rounded-field ${open ? 'bg-fill-2' : 'bg-fill-3'} ${variant === 'row' ? 'h-9 px-3' : 'h-11 px-4'} ${disabled ? 'opacity-70' : ''}`}
      >
        {variant === 'field' ? <Icon name="calendar-days" size={18} color="label-2" /> : null}
        <Text numberOfLines={1} className={`tabular text-body ${variant === 'field' ? 'min-w-0 flex-1' : ''} ${shown ? '' : 'text-label-3'}`}>
          {shown || 'Escolher data'}
        </Text>
      </Press>
    </Popover>
  );
}
