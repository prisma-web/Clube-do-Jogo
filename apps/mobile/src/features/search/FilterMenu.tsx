import { useState } from 'react';
import { Keyboard } from 'react-native';
import { Chip } from '@/components/Chip';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { spacing, themedStyles } from '@/theme';
import type { FilterOption } from './search-filters';

export function FilterMenu<T>({ title, options, value, onChange }: {
  title: string;
  options: ReadonlyArray<FilterOption<T>>;
  value: T;
  onChange: (value: T) => void;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const chosen = options.find(option => option.value === value);
  const active = value !== options[0].value;
  return (
    <>
      <Chip
        label={chosen && value !== null ? chosen.label : title}
        icon="chevron-down"
        selected={active}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
      />
      <Sheet visible={open} title={title} onClose={() => setOpen(false)}>
        <SheetScrollView contentContainerStyle={styles.options}>
          {options.map(option => (
            <Chip
              key={option.label}
              label={option.label}
              selected={option.value === value}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
            />
          ))}
        </SheetScrollView>
      </Sheet>
    </>
  );
}

const useStyles = themedStyles(() => ({
  options: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm, rowGap: spacing.md, padding: spacing.lg },
}));
