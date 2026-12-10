import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Icon, Text, type IconName } from '@/ui/base';
import { useTones, type Tone } from './tone';

export function Notice({ icon, title, tone, children }: { icon?: IconName; title: string; tone?: Tone; children?: ReactNode }) {
  const tones = useTones();
  const paint = tone ? tones[tone] : null;
  return (
    <View accessibilityRole="summary" className={`flex-row gap-3 rounded-card px-4 py-3 ${paint ? '' : 'bg-surface-card'}`} style={paint ? { backgroundColor: paint.soft } : undefined}>
      {icon ? (
        <View className="pt-0.5">
          <Icon name={icon} size={20} color={paint?.text ?? 'label-2'} />
        </View>
      ) : null}
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-subhead font-semibold" color={paint?.text}>
          {title}
        </Text>
        {typeof children === 'string' ? <Text className="text-subhead text-label-2">{children}</Text> : children}
      </View>
    </View>
  );
}
