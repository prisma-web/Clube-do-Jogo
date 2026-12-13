import { View } from 'react-native';
import {
  CLUB_PROGRESS_EMPTY,
  CLUB_PROGRESS_LABELS,
  clubProgressAccessibleLabel,
  groupProgress,
  progressCountItems,
  progressCounts,
  type GameProgress,
  type ProgressStatus,
} from '@clube-do-jogo/domain';
import { useColor } from '@/theme';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Avatar } from '@/ui/media';
import { useTones, type Tone } from '../voting/tone';
import { bounded, CLUB_MEMBERS_MAX, FEW_MAX } from '@/ui/bounded';
import { RollingNumber } from '@/ui/rolling-number';

const MAX_FACES = 7;

export const progressMeta: Record<ProgressStatus, { label: string; icon: IconName; tone: Tone | null }> = {
  not_started: { label: CLUB_PROGRESS_LABELS.not_started, icon: 'circle', tone: null },
  started: { label: CLUB_PROGRESS_LABELS.started, icon: 'play-circle', tone: 'info' },
  finished: { label: CLUB_PROGRESS_LABELS.finished, icon: 'circle-check', tone: 'positive' },
};

const faceMark: Partial<Record<ProgressStatus, { icon: IconName; tone: Tone }>> = {
  finished: { icon: 'check', tone: 'positive' },
  started: { icon: 'play', tone: 'info' },
};

export function profileOf(row: GameProgress) {
  return row.profile ?? { id: row.user_id, name: 'Membro', avatar_url: null, avatar_crop: null };
}

export function ClubFaces({ rows, onOpen }: { rows: readonly GameProgress[]; onOpen?: () => void }) {
  const tones = useTones();
  const ring = useColor('surface-card');
  const label = clubProgressAccessibleLabel(rows.map((row) => ({ status: row.status, profile: { name: profileOf(row).name } })));
  const people = groupProgress(rows).flatMap((group) => group.rows);
  const shown = people.length > MAX_FACES ? people.slice(0, MAX_FACES - 1) : people;
  const faces = (
    <View className="min-h-11 flex-row items-center gap-2">
      <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
        {bounded(shown, CLUB_MEMBERS_MAX).map((row) => {
          const mark = faceMark[row.status];
          const profile = profileOf(row);
          return (
            <View key={row.user_id}>
              <Avatar src={profile.avatar_url} crop={profile.avatar_crop} name={profile.name} size={36} />
              {mark ? (
                <View
                  className="absolute -bottom-0.5 -right-0.5 size-4 items-center justify-center rounded-full"
                  style={{ backgroundColor: tones[mark.tone].text, boxShadow: `0 0 0 2px ${ring}` }}
                >
                  <Icon name={mark.icon} size={10} strokeWidth={4} color={ring} />
                </View>
              ) : null}
            </View>
          );
        })}
        {people.length > shown.length ? (
          <View className="size-9 items-center justify-center rounded-full bg-fill-3">
            <Text className="text-footnote font-semibold tabular text-label-2">+{people.length - shown.length}</Text>
          </View>
        ) : null}
      </View>
      {onOpen ? <Icon name="chevron-right" size={16} color="label-3" /> : null}
    </View>
  );
  if (!onOpen) return <View accessible accessibilityRole="image" accessibilityLabel={label}>{faces}</View>;
  return (
    <Press feedback="none" label={label} onPress={onOpen}>
      {faces}
    </Press>
  );
}

export function ProgressCounts({ rows }: { rows: readonly GameProgress[] | undefined }) {
  if (!rows) return <View className="h-[38px]" />;
  const { finished, playing } = progressCounts(rows);
  const items = progressCountItems(finished, playing);
  if (!items) return <Text className="text-footnote text-label-2">{CLUB_PROGRESS_EMPTY}</Text>;
  return (
    <View className="flex-row flex-wrap gap-x-5 gap-y-1">
      {bounded(items, FEW_MAX)
        .filter((item) => item.value !== 0)
        .map((item) => (
          <View key={item.label}>
            <RollingNumber value={item.value} className="text-headline" />
            <Text className="text-caption text-label-2">{item.label}</Text>
          </View>
        ))}
    </View>
  );
}

export function ProgressLabel({ status }: { status: ProgressStatus }) {
  const tones = useTones();
  const meta = progressMeta[status];
  return (
    <Text className="text-subhead text-label-2" style={meta.tone ? { color: tones[meta.tone].text } : undefined}>
      {meta.label}
    </Text>
  );
}
