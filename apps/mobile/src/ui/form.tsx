import { useState, type ReactNode } from 'react';
import { TextInput, View } from 'react-native';
import { compositeOver, parseColor } from '@clube-do-jogo/domain';
import { useColor } from '@/theme';
import { haptic, Icon, MAX_FONT_SCALE, Press, Text, type IconName } from './base';

const tones = {
  info: { icon: 'info', color: 'sys-blue' },
  success: { icon: 'circle-check', color: 'sys-green' },
  warning: { icon: 'triangle-alert', color: 'sys-orange' },
  error: { icon: 'alert-circle', color: 'sys-red' },
} satisfies Record<string, { icon: IconName; color: string }>;

function mixColor(front: string, back: string, share: number, opaque = true): string | undefined {
  const top = parseColor(front);
  const bottom = parseColor(back);
  if (!top) return undefined;
  if (!opaque || !bottom) return `rgba(${top.r}, ${top.g}, ${top.b}, ${share})`;
  const { r, g, b } = compositeOver({ ...top, a: share }, bottom);
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

export function Notice({ tone = 'info', title, children, action, icon, className = '', compact }: { tone?: keyof typeof tones; title?: string; children?: ReactNode; action?: ReactNode; icon?: IconName; className?: string; compact?: boolean }) {
  const style = tones[tone];
  const notice = useColor(style.color);
  const base = useColor('bg-2');
  const label = useColor('label');
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      className={`flex-row gap-3 rounded-card border-hairline px-4 ${compact ? 'items-center py-2' : 'items-start py-3'} ${className}`}
      style={{ backgroundColor: mixColor(notice, base, 0.12), borderColor: mixColor(notice, base, 0.32, false) }}
    >
      <View className={compact ? undefined : 'mt-0.5'}>
        <Icon name={icon ?? style.icon} size={20} color={mixColor(notice, label, 0.7) ?? style.color} />
      </View>
      <View className="min-w-0 flex-1">
        {title ? <Text className="text-subhead font-semibold text-label">{title}</Text> : null}
        {typeof children === 'string' ? <Text className={`text-subhead text-label-2 ${title ? 'mt-0.5' : ''}`}>{children}</Text> : children}
      </View>
      {action}
    </View>
  );
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function Stepper({ value, onChange, min, max, label, disabled, suffix }: { value: number; onChange: (value: number) => void; min: number; max: number; label: string; disabled?: boolean; suffix?: string }) {
  const change = (next: number) => {
    const to = clamp(next, min, max);
    if (to === value) return;
    haptic.tick();
    onChange(to);
  };
  const less = disabled || value <= min;
  const more = disabled || value >= max;
  return (
    <View accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: `${value}${suffix ?? ''}` }} className="flex-row items-center gap-3">
      <Text className="min-w-8 text-right text-body text-label-2" style={{ fontVariant: ['tabular-nums'] }}>
        {value}
        {suffix}
      </Text>
      <View className={`flex-row items-center overflow-hidden rounded-button bg-fill-3 ${disabled ? 'opacity-70' : ''}`}>
        <Press feedback="row" label={`Diminuir ${label.toLowerCase()}`} disabled={less} onPress={() => change(value - 1)} className="h-8 w-11 items-center justify-center">
          <Icon name="minus" size={16} color={less ? 'label-4' : 'label'} />
        </Press>
        <View className="h-5 w-hairline bg-separator" />
        <Press feedback="row" label={`Aumentar ${label.toLowerCase()}`} disabled={more} onPress={() => change(value + 1)} className="h-8 w-11 items-center justify-center">
          <Icon name="plus" size={16} color={more ? 'label-4' : 'label'} />
        </Press>
      </View>
    </View>
  );
}

export function RowNumber({ value, onChange, min, max, label, suffix, disabled }: { value: number; onChange: (value: number) => void; min: number; max: number; label: string; suffix?: string; disabled?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const accent = useColor('accent');
  return (
    <View className="flex-row items-center gap-2">
      <TextInput
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        accessibilityLabel={label}
        keyboardType="number-pad"
        selectTextOnFocus
        editable={!disabled}
        cursorColor={accent}
        selectionColor={accent}
        value={draft ?? (Number.isFinite(value) ? String(value) : '')}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, '');
          setDraft(digits);
          if (digits) onChange(Number(digits));
        }}
        onBlur={() => {
          setDraft(null);
          onChange(clamp(Math.round(Number.isFinite(value) ? value : min), min, max));
        }}
        className={`ui-text h-9 w-16 rounded-field bg-fill-3 px-2 text-right text-body text-label ${disabled ? 'opacity-70' : ''}`}
        style={{ includeFontPadding: false, fontVariant: ['tabular-nums'] }}
      />
      {suffix ? <Text className="text-body text-label-2">{suffix}</Text> : null}
    </View>
  );
}

export function FormRow({ label, hint, error, children, stacked, className = '' }: { label: string; hint?: string; error?: string | null; children: ReactNode; stacked?: boolean; className?: string }) {
  return (
    <View className={`min-h-11 px-4 py-2 ${className}`}>
      <View className={stacked ? 'gap-2' : 'min-h-7 flex-row items-center justify-between gap-3'}>
        <View className={stacked ? '' : 'min-w-0 flex-1'}>
          <Text className="text-body text-label">{label}</Text>
          {hint && !error ? <Text className="mt-0.5 text-subhead text-label-2">{hint}</Text> : null}
        </View>
        <View className={stacked ? '' : 'shrink-0'}>{children}</View>
      </View>
      {error ? (
        <Text accessibilityRole="alert" className="mt-1.5 text-footnote text-sys-red">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
