import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { chooseDate, dateChoice, dateChoiceLabels, type DateChoice, type DatePrecision, type PartialDate } from '@clube-do-jogo/domain';
import { Chip } from '@/components/Chip';
import { decorInk, decorInkText, pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { pickerPage, turnPage } from './date-picker-core';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;
const CHOICES = Object.keys(dateChoiceLabels) as DateChoice[];
const ZOOM_OUT: Record<DatePrecision, DatePrecision> = { day: 'month', month: 'year', year: 'year' };
const ZOOM_IN: Record<DatePrecision, DatePrecision> = { year: 'month', month: 'day', day: 'day' };
const PREVIOUS: Record<DatePrecision, string> = { day: 'Mês anterior', month: 'Ano anterior', year: 'Anos anteriores' };
const NEXT: Record<DatePrecision, string> = { day: 'Próximo mês', month: 'Próximo ano', year: 'Próximos anos' };

export function DateField({ value, today, onChange }: {
  value: PartialDate | null;
  today: string;
  onChange: (value: PartialDate | null) => void;
}) {
  const styles = useStyles();
  const [choice, setChoice] = useState<DateChoice>(() => dateChoice(value, today));
  return (
    <View style={styles.field}>
      <View style={styles.choices}>
        {CHOICES.map(option => (
          <Chip
            key={option}
            large
            label={dateChoiceLabels[option]}
            selected={option === choice}
            onPress={() => {
              setChoice(option);
              onChange(chooseDate(option, value, today));
            }}
          />
        ))}
      </View>
      {value && (choice === 'day' || choice === 'month' || choice === 'year') ? (
        <DatePicker key={choice} precision={choice} value={value} today={today} onPick={date => onChange({ date, precision: choice })} />
      ) : null}
    </View>
  );
}

function DatePicker({ precision, value, today, onPick }: {
  precision: DatePrecision;
  value: PartialDate;
  today: string;
  onPick: (date: string) => void;
}) {
  const styles = useStyles();
  const [level, setLevel] = useState<DatePrecision>(precision);
  const [shown, setShown] = useState(value.date);
  const page = pickerPage(level, shown, value, today);
  return (
    <View>
      <View style={styles.header}>
        <PageButton icon="chevron-back" label={PREVIOUS[level]} disabled={!page.hasPrevious} onPress={() => setShown(turnPage(level, shown, -1))} />
        <Pressable
          onPress={() => setLevel(ZOOM_OUT[level])}
          disabled={level === 'year'}
          accessibilityRole="button"
          accessibilityLabel={level === 'year' ? page.title : `${page.title}. Trocar ${level === 'day' ? 'mês ou ano' : 'ano'}`}
          style={pressedStyle(styles.title)}
        >
          <Text style={styles.titleText}>{page.title}</Text>
        </Pressable>
        <PageButton icon="chevron-forward" label={NEXT[level]} disabled={!page.hasNext} onPress={() => setShown(turnPage(level, shown, 1))} />
      </View>
      {level === 'day' ? (
        <View style={styles.grid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {WEEKDAYS.map((letter, index) => <Text key={index} style={styles.weekday}>{letter}</Text>)}
        </View>
      ) : null}
      <View style={styles.grid}>
        {page.cells.map((cell, index) => cell ? (
          <Pressable
            key={cell.date}
            disabled={cell.disabled}
            onPress={() => {
              if (level === precision) {
                onPick(cell.date);
                return;
              }
              setShown(cell.date);
              setLevel(ZOOM_IN[level]);
            }}
            accessibilityRole="button"
            accessibilityLabel={cell.spoken}
            accessibilityState={{ selected: cell.selected, disabled: cell.disabled }}
            style={pressedStyle(styles.cell, level !== 'day' && styles.wideCell, cell.selected && styles.selected)}
          >
            <Text style={[styles.cellText, cell.disabled && styles.disabledText, cell.selected && styles.selectedText]}>{cell.label}</Text>
          </Pressable>
        ) : <View key={`blank-${index}`} style={styles.cell} />)}
      </View>
    </View>
  );
}

function PageButton({ icon, label, disabled, onPress }: { icon: 'chevron-back' | 'chevron-forward'; label: string; disabled: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={pressedStyle(styles.pageButton)}>
      <Ionicons name={icon} size={20} color={disabled ? colors.zinc700 : colors.violet300} />
    </Pressable>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  field: { gap: spacing.sm, paddingBottom: spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleText: { fontSize: 15, fontWeight: '700', color: colors.foreground, fontVariant: ['tabular-nums'] },
  pageButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.28%', height: 20, textAlign: 'center', fontSize: 12, fontWeight: '600', color: colors.zinc500 },
  cell: { width: '14.28%', height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radii.md },
  wideCell: { width: '25%', height: 44 },
  selected: { backgroundColor: colors.violet600, ...decorInk(decor) },
  cellText: { fontSize: 15, color: colors.foreground, fontVariant: ['tabular-nums'] },
  disabledText: { color: colors.zinc700 },
  selectedText: { fontWeight: '800', color: colors.primaryOn, ...decorInkText(decor) },
}));
