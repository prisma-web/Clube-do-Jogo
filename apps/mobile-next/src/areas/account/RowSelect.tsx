import { Icon, Press, Text } from '@/ui/base';

export function RowSelect<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean }) {
  const current = options.find((option) => option.value === value)?.label ?? 'Escolher';
  return (
    <Press
      feedback="none"
      label={`${label}: ${current}`}
      disabled={disabled}
      menuOnTap
      menuAlign="end"
      menu={options.map((option) => ({ title: option.label, checked: option.value === value, onPress: () => option.value !== value && onChange(option.value) }))}
      className={`h-11 max-w-[55%] min-w-0 flex-row items-center gap-1 pl-2 ${disabled ? 'opacity-70' : ''}`}
    >
      <Text numberOfLines={1} className="min-w-0 shrink text-right text-body text-label-2">
        {current}
      </Text>
      <Icon name="chevrons-up-down" size={16} color="label-3" />
    </Press>
  );
}
