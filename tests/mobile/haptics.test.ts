import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const platform = { OS: 'android', Version: 36 };
const calls: string[] = [];
const AndroidHaptics = { Segment_Tick: 'segment-tick', Clock_Tick: 'clock-tick', Context_Click: 'context-click', Long_Press: 'long-press', Confirm: 'confirm', Reject: 'reject' };

mock.module('react-native', { namedExports: { Platform: platform } });
mock.module('expo-haptics', {
  namedExports: {
    AndroidHaptics,
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
    NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
    performAndroidHapticsAsync: async (type: string) => void calls.push(`android:${type}`),
    selectionAsync: async () => void calls.push('selection'),
    impactAsync: async (style: string) => void calls.push(`impact:${style}`),
    notificationAsync: async (type: string) => void calls.push(`notification:${type}`),
  },
});

async function fire(os: string, version: number | string) {
  Object.assign(platform, { OS: os, Version: version });
  calls.length = 0;
  const { haptic } = await import('../../apps/mobile/src/ui/haptics');
  haptic.tick();
  haptic.light();
  haptic.lift();
  haptic.done();
  haptic.warn();
  return [...calls];
}

test('Android uses the system haptic constants, never the vibrator calls', async () => {
  assert.deepEqual(await fire('android', 36), ['android:segment-tick', 'android:context-click', 'android:long-press', 'android:confirm', 'android:reject']);
});

test('Android below the API of a constant falls back to one that exists there', async () => {
  assert.deepEqual(await fire('android', 33), ['android:clock-tick', 'android:context-click', 'android:long-press', 'android:confirm', 'android:reject']);
  assert.deepEqual(await fire('android', 29), ['android:clock-tick', 'android:context-click', 'android:long-press', 'android:context-click', 'android:long-press']);
});

test('iOS keeps its feedback generators', async () => {
  assert.deepEqual(await fire('ios', '26.0'), ['selection', 'impact:light', 'impact:medium', 'notification:success', 'notification:warning']);
});
