import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { REM } from '@/theme';
import { haptic, Icon, Press, Text } from './base';
import { Popover } from './popover';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectCoreProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  disabled?: boolean;
  placeholder?: string;
}

const ROW = 2.75 * REM;
const LIST_MAX = 22 * REM;
const LIST_MIN = 12 * REM;

function OptionList<T extends string>({ options, value, onChoose }: { options: readonly SelectOption<T>[]; value: T; onChoose: (value: T) => void }) {
  const { width } = useWindowDimensions();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const selected = options.findIndex((o) => o.value === value);
  return (
    <ScrollView
      ref={list}
      accessibilityRole="list"
      bounces={false}
      showsVerticalScrollIndicator={false}
      style={{ maxHeight: LIST_MAX, maxWidth: Math.min(340, width - 24) }}
      contentContainerClassName="p-1"
      onLayout={(e) => {
        const box = e.nativeEvent.layout.height;
        if (selected > 0) list.current?.scrollTo({ y: Math.max(0, 4 + selected * ROW - (box - ROW) / 2), animated: false });
      }}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Press
            key={option.value}
            feedback="row"
            disabled={option.disabled}
            accessibilityRole="menuitem"
            accessibilityState={{ selected: on, disabled: !!option.disabled }}
            label={option.label}
            onPress={() => onChoose(option.value)}
            className="min-h-11 flex-row items-center gap-2 rounded-control pl-2 pr-3"
          >
            <View className="w-5 shrink-0 items-center">{on ? <Icon name="check" size={16} strokeWidth={2.6} color="accent-text" /> : null}</View>
            <Text numberOfLines={1} className={`min-w-0 flex-1 text-body ${on ? 'font-medium' : ''} ${option.disabled ? 'text-label-3' : ''}`}>
              {option.label}
            </Text>
          </Press>
        );
      })}
    </ScrollView>
  );
}

function useSelect<T extends string>({ value, onValueChange, options, disabled }: SelectCoreProps<T>) {
  const [open, setOpen] = useState(false);
  const choose = (next: T) => {
    setOpen(false);
    if (next !== value) {
      haptic.tick();
      onValueChange(next);
    }
  };
  return {
    open,
    setOpen,
    toggle: () => !disabled && setOpen(!open),
    label: options.find((o) => o.value === value)?.label,
    list: <OptionList options={options} value={value} onChoose={choose} />,
  };
}

export function Select<T extends string>({ label, hint, className = '', placeholder = 'Escolher', ...core }: SelectCoreProps<T> & { label: string; hint?: string; className?: string }) {
  const state = useSelect(core);
  return (
    <View className={`min-w-0 ${className}`}>
      <Text className="mb-1.5 px-4 text-footnote font-medium text-label-2">{label}</Text>
      <Popover open={state.open} onOpenChange={state.setOpen} content={state.list} label={label} minWidth={LIST_MIN} matchWidth>
        <Press
          feedback="none"
          accessibilityRole="combobox"
          accessibilityState={{ expanded: state.open, disabled: !!core.disabled }}
          label={`${label}: ${state.label ?? placeholder}`}
          disabled={core.disabled}
          onPress={state.toggle}
          className={`h-11 flex-row items-center rounded-field pl-4 pr-3 ${state.open ? 'bg-fill-2' : 'bg-fill-3'} ${core.disabled ? 'opacity-70' : ''}`}
        >
          <Text numberOfLines={1} className={`min-w-0 flex-1 text-body ${state.label ? '' : 'text-label-3'}`}>
            {state.label ?? placeholder}
          </Text>
          <Icon name="chevrons-up-down" size={16} color="label-3" />
        </Press>
      </Popover>
      {hint ? <Text className="mt-1.5 px-4 text-footnote text-label-3">{hint}</Text> : null}
    </View>
  );
}

export function RowSelect<T extends string>({ label, placeholder = 'Escolher', ...core }: SelectCoreProps<T> & { label: string }) {
  const state = useSelect(core);
  const { width } = useWindowDimensions();
  return (
    <Popover open={state.open} onOpenChange={state.setOpen} content={state.list} label={label} align="end" minWidth={LIST_MIN}>
      <Press
        feedback="none"
        accessibilityRole="combobox"
        accessibilityState={{ expanded: state.open, disabled: !!core.disabled }}
        label={`${label}: ${state.label ?? placeholder}`}
        disabled={core.disabled}
        onPress={state.toggle}
        className={`h-11 min-w-0 flex-row items-center gap-1 rounded-control pl-2 pr-0.5 ${core.disabled ? 'opacity-70' : ''}`}
        style={{ maxWidth: width * 0.55 }}
      >
        <Text numberOfLines={1} className={`min-w-0 shrink text-body ${state.open ? 'text-label' : 'text-label-2'}`}>
          {state.label ?? placeholder}
        </Text>
        <Icon name="chevrons-up-down" size={16} color="label-3" />
      </Press>
    </Popover>
  );
}
