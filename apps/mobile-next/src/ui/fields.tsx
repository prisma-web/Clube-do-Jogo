import { useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';
import { useColor, useRadius } from '@/theme';
import { Icon, MAX_FONT_SCALE, Press, Text } from './base';

type InputProps = Omit<ComponentProps<typeof TextInput>, 'style' | 'className'>;

export interface TextFieldProps extends InputProps {
  label?: string;
  hint?: string;
  error?: string | null;
  trailing?: ReactNode;
  action?: ReactNode;
  className?: string;
  inputClassName?: string;
  multiline?: boolean;
}

export function TextField({ label, hint, error, trailing, action, className = '', inputClassName = '', multiline, ...props }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const placeholder = useColor('label-3');
  const accent = useColor('accent');
  const red = useColor('sys-red');
  const field = useRadius('field');
  const ring = error ? { borderColor: red, borderWidth: 1.5 } : focused ? { borderColor: accent, borderWidth: 2 } : { borderColor: 'transparent', borderWidth: 2 };
  return (
    <View className={`min-w-0 ${className}`}>
      {label || action ? (
        <View className={`mb-1.5 min-h-5 flex-row items-center justify-between gap-3 pl-4 ${action ? '' : 'pr-4'}`}>
          {label ? <Text className="text-footnote font-medium text-label-2">{label}</Text> : null}
          {action}
        </View>
      ) : null}
      <View className="justify-center">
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
          className={`ui-text bg-fill-3 text-body text-label ${multiline ? 'min-h-28 px-4 py-2.5' : `h-11 rounded-field pl-4 ${trailing ? 'pr-11' : 'pr-4'}`} ${inputClassName}`}
          style={[{ includeFontPadding: false }, ring, multiline ? { borderRadius: Math.min(field, 20) } : null]}
        />
        {trailing ? <View className="absolute bottom-0 right-1 top-0 flex-row items-center">{trailing}</View> : null}
      </View>
      {error ? <Text className="mt-1.5 px-4 text-footnote text-sys-red">{error}</Text> : hint ? <Text className="mt-1.5 px-4 text-footnote text-label-3">{hint}</Text> : null}
    </View>
  );
}

export function TextArea(props: Omit<TextFieldProps, 'multiline' | 'trailing'>) {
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
        className="ui-text h-11 rounded-field bg-fill-3 pl-10 pr-10 text-body text-label"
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
