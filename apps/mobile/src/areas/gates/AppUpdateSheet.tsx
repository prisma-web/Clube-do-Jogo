import { useState } from 'react';
import { View } from 'react-native';
import { appUpdateLabels } from '@clube-do-jogo/domain';
import { formatSemver } from '@/updates/release';
import type { UpdateFlow } from '@/updates/update-flow';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/form';
import { Sheet } from '@/ui/sheet';

type ShownFlow = Exclude<UpdateFlow, { phase: 'idle' }>;

export function AppUpdateSheet({ open, flow, onAccept, onDismiss }: { open: boolean; flow: UpdateFlow; onAccept: () => void; onDismiss: () => void }) {
  const [lastShown, setLastShown] = useState<ShownFlow | null>(null);
  if (flow.phase !== 'idle' && flow !== lastShown) setLastShown(flow);
  const shown = flow.phase === 'idle' ? lastShown : flow;
  if (!shown) return null;

  const { installed, release } = shown.update;
  const busy = shown.phase === 'downloading' || shown.phase === 'installing';

  return (
    <Sheet
      open={open}
      onClose={onDismiss}
      title={appUpdateLabels.title}
      footer={
        <View className="gap-3">
          {shown.phase === 'available' ? <Text className="text-footnote text-label-2">{appUpdateLabels.permissionHint}</Text> : null}
          {shown.phase === 'downloading' ? (
            <View className="gap-2">
              <View accessible accessibilityRole="progressbar" accessibilityLabel={appUpdateLabels.progress} accessibilityValue={{ min: 0, max: 100, now: shown.percent }} className="h-1.5 overflow-hidden rounded-full bg-fill-3">
                <View className="h-full rounded-full bg-accent" style={{ width: `${shown.percent}%` }} />
              </View>
              <Text className="text-footnote text-label-2">{appUpdateLabels.downloading(shown.percent)}</Text>
            </View>
          ) : null}
          {shown.phase === 'installing' ? <Text className="text-footnote text-label-2">{appUpdateLabels.installing}</Text> : null}
          {shown.phase === 'error' ? <Notice tone="error">{appUpdateLabels.failed}</Notice> : null}
          <View className="flex-row gap-3">
            <Button grow={1} variant="gray" title={shown.phase === 'downloading' ? appUpdateLabels.cancel : appUpdateLabels.later} onPress={onDismiss} />
            <Button grow={1} title={shown.phase === 'error' ? appUpdateLabels.retry : appUpdateLabels.update} loading={busy} onPress={onAccept} />
          </View>
        </View>
      }
    >
      <View className="gap-2 py-2">
        <Text accessibilityRole="header" display className="text-title3 text-label">
          {appUpdateLabels.available(formatSemver(release.version))}
        </Text>
        <Text className="text-subhead text-label-2">{appUpdateLabels.description(formatSemver(installed))}</Text>
        {release.notes ? (
          <View className="mt-3 gap-1">
            <Text className="text-footnote font-medium text-accent-text">{appUpdateLabels.notes}</Text>
            <Text className="text-footnote text-label">{release.notes}</Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
