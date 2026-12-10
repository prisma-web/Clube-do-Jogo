import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';
import { useColor } from '@/theme';
import { Icon, MAX_FONT_SCALE, Press, Text } from './base';

type InputProps = Omit<ComponentProps<typeof TextInput>, 'style' | 'className'>;

export interface TextFieldProps extends InputProps {
  label?: string;
  hint?: string;
  error?: string | null;
  className?: string;
  multiline?: boolean;
}

export function TextField({ label, hint, error, className = '', multiline, ...props }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const placeholder = useColor('label-3');
  const accent = useColor('accent');
  return (
    <View className={`min-w-0 ${className}`}>
      {label ? <Text className="mb-1.5 px-4 text-footnote font-medium text-label-2">{label}</Text> : null}
      <TextInput
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        placeholderTextColor={placeholder}
        cursorColor={accent}
        selectionColor={accent}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        accessibilityLabel={label ?? props.placeholder}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        className={`ui-text rounded-field bg-fill-4 px-4 text-body text-label ${multiline ? 'min-h-28 py-3' : 'h-11'} ${error ? 'border border-sys-red' : focused ? 'border border-accent' : 'border border-transparent'}`}
        style={{ includeFontPadding: false }}
      />
      {error ? <Text className="mt-1.5 px-4 text-footnote text-sys-red">{error}</Text> : hint ? <Text className="mt-1.5 px-4 text-footnote text-label-3">{hint}</Text> : null}
    </View>
  );
}

export function TextArea(props: Omit<TextFieldProps, 'multiline'>) {
  return <TextField multiline {...props} />;
}

export function SearchField({ value, onChangeText, placeholder = 'Buscar', loading, className = '', ...props }: InputProps & { loading?: boolean; className?: string }) {
  const muted = useColor('label-3');
  const accent = useColor('accent');
  return (
    <View className={`relative min-w-0 justify-center ${className}`}>
      <View pointerEvents="none" className="absolute left-3 z-10">
        {loading ? <ActivityIndicator size="small" color={muted} /> : <Icon name="search" size={18} color="label-3" />}
      </View>
      <TextInput
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={muted}
        cursorColor={accent}
        selectionColor={accent}
        returnKeyType="search"
        accessibilityRole="search"
        {...props}
        className="ui-text h-10 rounded-field bg-fill-3 pl-10 pr-10 text-body text-label"
        style={{ includeFontPadding: false }}
      />
      {value ? (
        <Press label="Limpar busca" feedback="none" hitSlop={8} onPress={() => onChangeText?.('')} className="absolute right-2 size-7 items-center justify-center">
          <View className="size-[18px] items-center justify-center rounded-full bg-label-3">
            <Icon name="x" size={12} strokeWidth={3} color="bg" />
          </View>
        </Press>
      ) : null}
    </View>
  );
}
