import { useState } from 'react';
import { View } from 'react-native';
import { Icon, Text } from '@/ui/base';
import { bounded, FEW_MAX } from '@/ui/bounded';
import { Button } from '@/ui/button';
import { ListRow, ListSection } from '@/ui/list';
import { Sheet } from '@/ui/sheet';

export function SortSheetButton<S extends string>({
  value,
  options,
  labels,
  hints,
  title,
  footnote,
  onChange,
  variant = 'gray',
}: {
  value: S;
  options: readonly S[];
  labels: Readonly<Record<S, string>>;
  hints?: Readonly<Partial<Record<S, string>>>;
  title: string;
  footnote?: string;
  onChange: (value: S) => void;
  variant?: 'gray' | 'filled';
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size="sm" title={labels[value]} iconAfter="chevron-down" onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <View className="gap-3 pb-2">
          <ListSection>
            {bounded(options, FEW_MAX).map((option) => (
              <ListRow
                key={option}
                title={labels[option]}
                subtitle={hints?.[option]}
                selected={option === value}
                chevron={false}
                trailing={option === value ? <Icon name="check" size={20} color="accent-text" /> : undefined}
                onPress={() => {
                  setOpen(false);
                  if (option !== value) onChange(option);
                }}
              />
            ))}
          </ListSection>
          {footnote ? <Text className="px-4 text-footnote text-label-2">{footnote}</Text> : null}
        </View>
      </Sheet>
    </>
  );
}
