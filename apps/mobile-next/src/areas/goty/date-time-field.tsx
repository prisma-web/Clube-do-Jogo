import { useState } from 'react';
import { View } from 'react-native';
import { dateTimeFieldLabels, formatClockMinutes, parseClockText } from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { DatePicker } from '@/ui/date-picker';
import { TextField } from '@/ui/fields';
import { REM } from '@/theme';

const compose = (day: string, time: string) => {
  const minutes = parseClockText(time);
  return day && minutes !== null ? `${day}T${formatClockMinutes(minutes)}` : '';
};

export function DateTimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [day, setDay] = useState(value.slice(0, 10));
  const [time, setTime] = useState(value.slice(11, 16));
  const [outside, setOutside] = useState(value);
  if (value !== outside) {
    setOutside(value);
    if (value !== compose(day, time)) {
      setDay(value.slice(0, 10));
      setTime(value.slice(11, 16));
    }
  }
  const emit = (nextDay: string, nextTime: string) => {
    const next = compose(nextDay, nextTime);
    if (next !== value) {
      setOutside(next);
      onChange(next);
    }
  };
  const minutes = parseClockText(time);
  const error = time && minutes === null ? dateTimeFieldLabels.timeFormat : day && !time ? dateTimeFieldLabels.timeMissing : !day && time ? dateTimeFieldLabels.dateMissing : null;
  return (
    <View className="min-w-0">
      <Text className="mb-1.5 px-4 text-footnote font-medium text-label-2">{label}</Text>
      <View className="flex-row gap-2">
        <DatePicker
          variant="field"
          label={dateTimeFieldLabels.date}
          value={day}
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
          value={time}
          onChangeText={(next) => {
            setTime(next);
            emit(day, next);
          }}
          onBlur={() => minutes !== null && setTime(formatClockMinutes(minutes))}
        />
        </View>
      </View>
      {error ? <Text className="mt-1.5 px-4 text-footnote text-sys-red">{error}</Text> : null}
    </View>
  );
}
