import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Line } from 'react-native-svg';
import { retrospectiveCopy, retrospectiveMemberName, retrospectiveShortMonth, type Profile, type RetrospectiveStageTone } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { useColor } from '@/theme';
import { timing } from '@/theme/motion';
import { Icon, Press, Text } from '@/ui/base';
import { IconButton } from '@/ui/button';
import { Avatar, Poster } from '@/ui/media';
import { bounded, CLUB_MEMBERS_MAX, FEW_MAX } from '@/ui/bounded';

export const RetrospectiveNav = createContext<{ openGame: (gameId: string) => void }>({ openGame: () => undefined });

export const useRetrospectiveNav = () => use(RetrospectiveNav);

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const toneColor: Record<RetrospectiveStageTone, string> = {
  finished: 'sys-green',
  started: 'sys-orange',
  skipped: 'label-3',
};

export function ProgressRing({ ratio, tone, size, strokeWidth = 4 }: { ratio: number; tone: RetrospectiveStageTone; size: number; strokeWidth?: number }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, ratio));
  const progress = useSharedValue(0);
  const track = useColor('fill-2');
  const stroke = useColor(toneColor[tone]);
  useEffect(() => {
    progress.set(withTiming(clamped, timing.glide));
  }, [clamped, progress]);
  const props = useAnimatedProps(() => ({ strokeDasharray: `${circumference * progress.get()} ${circumference}` }));
  return (
    <View pointerEvents="none" className="absolute inset-0" style={{ transform: [{ rotate: '-90deg' }] }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={strokeWidth} />
        {clamped > 0 ? <AnimatedCircle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" animatedProps={props} /> : null}
      </Svg>
    </View>
  );
}

export function DottedLine({ height, width = 2 }: { height: number; width?: number }) {
  const color = useColor('label-4');
  return (
    <Svg width={width} height={height}>
      <Line x1={width / 2} y1={0} x2={width / 2} y2={height} stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={`0.1 ${width * 3}`} />
    </Svg>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" className="mb-3 text-headline text-label">
      {children}
    </Text>
  );
}

export function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-w-0">
      <Text numberOfLines={1} className="tabular text-title2 text-label">
        {value}
      </Text>
      <Text className="text-footnote text-label-2">{label}</Text>
    </View>
  );
}

export function StatGrid({ children, columns = 2 }: { children: ReactNode[]; columns?: number }) {
  return (
    <View className="flex-row flex-wrap">
      {bounded(children, FEW_MAX).map((child, index) => (
        <View key={index} className="pb-4 pr-3" style={{ width: `${100 / columns}%` }}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function MemberPicker({ members, selectedId, onSelect, label }: { members: Profile[]; selectedId: string | null; onSelect: (id: string) => void; label: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
      {bounded(members, CLUB_MEMBERS_MAX).map((member) => {
        const selected = member.id === selectedId;
        return (
          <Press
            key={member.id}
            label={retrospectiveMemberName(member)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onSelect(member.id)}
            className={`min-h-11 flex-row items-center gap-2 rounded-button py-1 pl-1.5 pr-3.5 ${selected ? 'bg-accent-soft' : 'bg-fill-3'}`}
          >
            <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} size={32} />
            <Text numberOfLines={1} className={`max-w-24 text-subhead ${selected ? 'font-semibold text-accent-text' : 'text-label-2'}`}>
              {retrospectiveMemberName(member)}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

export function AnimatedBar({ percent, tone, index = 0 }: { percent: number; tone: string; index?: number }) {
  const width = useSharedValue(0);
  const target = Math.max(0, Math.min(100, percent));
  useEffect(() => {
    width.set(withDelay(Math.min(index, 12) * 50, withTiming(target, timing.open)));
  }, [index, target, width]);
  const style = useAnimatedStyle(() => ({ width: `${width.get()}%` }));
  return (
    <View className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill-2">
      <Animated.View className={`h-full rounded-full ${tone}`} style={style} />
    </View>
  );
}

export function GameRowButton({ month, gameId, title, coverUrl, onPress, children }: { month: string; gameId: string; title: string; coverUrl: string | null; onPress: () => void; children?: ReactNode }) {
  const { openGame } = useRetrospectiveNav();
  return (
    <View className="-mx-2 flex-row items-center gap-1">
      <Press feedback="row" label={title} onPress={onPress} className="min-w-0 flex-1 flex-row items-center gap-3 rounded-control px-2 py-1.5">
        <Poster src={coverUrl} title={title} width={36} radius={6} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-footnote text-label-2">
            {retrospectiveShortMonth(month)}
          </Text>
          <Text numberOfLines={1} className="text-body text-label">
            {title}
          </Text>
        </View>
        {children}
        <Icon name="chevron-right" size={16} color="label-4" />
      </Press>
      <IconButton icon="info" size="sm" variant="plain" label={retrospectiveCopy.openGame(title)} onPress={() => openGame(gameId)} />
    </View>
  );
}

export function RoundCover({ src, size, dim }: { src: string | null | undefined; size: number; dim?: boolean }) {
  const [failed, setFailed] = useState(false);
  const url = imageUrl(src);
  return (
    <View className="overflow-hidden rounded-full bg-fill-3" style={{ width: size, height: size, opacity: dim ? 0.45 : 1 }}>
      {url && !failed ? <Image source={url} cachePolicy="memory-disk" contentFit="cover" transition={timing.fade.duration} onError={() => setFailed(true)} style={{ width: size, height: size }} /> : null}
    </View>
  );
}
