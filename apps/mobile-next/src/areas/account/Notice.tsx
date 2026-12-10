import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Icon, Text, type IconName } from '@/ui/base';
import { useColor } from '@/theme';

const TONES = {
  info: { icon: 'info', color: 'sys-blue' },
  success: { icon: 'check-circle-2', color: 'sys-green' },
  warning: { icon: 'triangle-alert', color: 'sys-orange' },
  error: { icon: 'alert-circle', color: 'sys-red' },
} as const satisfies Record<string, { icon: IconName; color: string }>;

export type NoticeTone = keyof typeof TONES;

function withAlpha(color: string, alpha: number) {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${Math.round(alpha * 255).toString(16).padStart(2, '0')}` : color;
}

export function Notice({ tone = 'info', title, children, action }: { tone?: NoticeTone; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const look = TONES[tone];
  const color = useColor(look.color);
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : 'summary'}
      accessibilityLiveRegion="polite"
      className="flex-row items-start gap-3 overflow-hidden rounded-card bg-bg-2 px-4 py-3"
      style={{ borderWidth: 0.5, borderColor: withAlpha(color, 0.32) }}
    >
      <View pointerEvents="none" className="absolute inset-0" style={{ backgroundColor: color, opacity: 0.12 }} />
      <View className="mt-0.5">
        <Icon name={look.icon} size={20} color={look.color} />
      </View>
      <View className="min-w-0 flex-1">
        {title ? <Text className="text-subhead font-semibold text-label">{title}</Text> : null}
        {children ? <Text className={`text-subhead text-label-2 ${title ? 'mt-0.5' : ''}`}>{children}</Text> : null}
      </View>
      {action}
    </View>
  );
}
