import { View } from 'react-native';
import type { AvatarCrop } from '@clube-do-jogo/domain';
import { hexMix, useColor, useTint } from '@/theme';
import { Text } from './base';
import { Avatar } from './media';

export interface PersonRef {
  id: string;
  name?: string | null;
  avatar_url?: string | null;
  avatar_crop?: AvatarCrop | null;
}

const RING = 2;
const OVERLAP = 8;

export function PersonAvatarStack({ people, max = 4, size = 28, ring = 'bg-2', className = '' }: { people: ReadonlyArray<PersonRef>; max?: number; size?: number; ring?: string; className?: string }) {
  const ringColor = useTint(ring);
  const surface = useColor('bg-2');
  const label = useColor('label');
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const circle = { width: size, height: size, borderRadius: size / 2 };
  const ringStyle = { position: 'absolute', top: -RING, left: -RING, right: -RING, bottom: -RING, borderRadius: size, borderWidth: RING, borderColor: ringColor } as const;
  return (
    <View className={`flex-row items-center ${className}`}>
      {shown.map((person, index) => (
        <View key={person.id} collapsable={false} style={{ ...circle, marginLeft: index ? -OVERLAP : 0 }}>
          <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={size} />
          <View pointerEvents="none" style={ringStyle} />
        </View>
      ))}
      {rest > 0 ? (
        <View collapsable={false} className="items-center justify-center" style={{ ...circle, backgroundColor: hexMix(label, ring === 'transparent' ? surface : ringColor, 0.13), marginLeft: shown.length ? -OVERLAP : 0 }}>
          <Text className="tabular font-semibold text-label-2" style={{ fontSize: 10 }}>
            +{rest}
          </Text>
          <View pointerEvents="none" style={ringStyle} />
        </View>
      ) : null}
    </View>
  );
}
