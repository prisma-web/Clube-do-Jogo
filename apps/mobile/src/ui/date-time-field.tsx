import { useState } from 'react';
import { View } from 'react-native';
import { dateTimeFieldLabels } from '@clube-do-jogo/domain';
import { composeDateTime, dateTimeFieldError, formatClockMinutes, parseClockTime } from '@clube-do-jogo/domain/when';
import { REM } from '@/theme';
import { Text } from './base';
import { DatePicker } from './date-picker';
import { TextField } from './fields';

export interface DateTimeRaw {
  day: string;
  time: string;
}

export interface DateTimeRules {
  required?: boolean;
  min?: string;
}

export function useDateTime(initial: string) {
  const split = (value: string) => ({ value, day: value.slice(0, 10), time: value.slice(11, 16) });
  const [state, setState] = useState(() => split(initial));
  return {
    value: state.value,
    raw: { day: state.day, time: state.time } as DateTimeRaw,
    touched: !!(state.day || state.time),
    error: (rules: DateTimeRules = {}) => dateTimeFieldError(state.day, state.time, rules),
    reset: (value: string) => setState(split(value)),
    field: { value: state.value, onChange: (value: string, raw: DateTimeRaw) => setState({ value, ...raw }) },
  };
}

export interface DateTimeFieldProps extends DateTimeRules {
  label: string;
  value: string;
  onChange: (value: string, raw: DateTimeRaw) => void;
  hint?: string;
  error?: string;
  live?: boolean;
}

export function DateTimeField({ label, value, onChange, hint, error, live, required, min }: DateTimeFieldProps) {
  const [day, setDay] = useState(value.slice(0, 10));
  const [time, setTime] = useState(value.slice(11, 16));
  const [outside, setOutside] = useState(value);
  if (value !== outside) {
    setOutside(value);
    if (value !== composeDateTime(day, time)) {
      setDay(value.slice(0, 10));
      setTime(value.slice(11, 16));
    }
  }
  const emit = (nextDay: string, nextTime: string) => {
    const next = composeDateTime(nextDay, nextTime);
    setOutside(next);
    onChange(next, { day: nextDay, time: nextTime });
  };
  const minutes = parseClockTime(time);
  const shown = error || (live ? dateTimeFieldError(day, time, { required, min }) : '');
  return (
    <View className="min-w-0">
      <Text className="mb-1.5 px-4 text-footnote font-medium text-label-2">{label}</Text>
      <View className="flex-row gap-2">
        <DatePicker
          variant="field"
          label={dateTimeFieldLabels.date}
          value={day}
          min={min?.slice(0, 10)}
          onChange={(next) => {
            setDay(next);
            emit(next, time);
          }}
          className="min-w-0 flex-1"
        />
        <View className="shrink-0" style={{ width: 5.5 * REM }}>
          <TextField
            accessibilityLabel={dateTimeFieldLabels.time}
            keyboardType="numbers-and-punctuation"
            autoComplete="off"
            placeholder="--:--"
            maxLength={6}
            selectTextOnFocus
            inputClassName="tabular text-center"
            value={time}
            onChangeText={(next) => {
              setTime(next);
              emit(day, next);
            }}
            onBlur={() => minutes !== null && setTime(formatClockMinutes(minutes))}
          />
        </View>
      </View>
      {shown ? <Text className="mt-1.5 px-4 text-footnote text-sys-red">{shown}</Text> : hint ? <Text className="mt-1.5 px-4 text-footnote text-label-3">{hint}</Text> : null}
    </View>
  );
}
