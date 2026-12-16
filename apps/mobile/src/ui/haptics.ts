import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ACHIEVEMENT_BEATS, FEEDBACK_MIN_GAP_MS, feedbackKind, type FeedbackEvent } from '@clube-do-jogo/domain';

const { AndroidHaptics: Android, ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notification } = Haptics;

function since(api: number, type: Haptics.AndroidHaptics, before: Haptics.AndroidHaptics) {
  return Number(Platform.Version) >= api ? type : before;
}

function feel(android: () => Haptics.AndroidHaptics, ios: () => Promise<void>) {
  void (Platform.OS === 'android' ? Haptics.performAndroidHapticsAsync(android()) : ios());
}

export const haptic = {
  tick: () => feel(() => since(34, Android.Segment_Tick, Android.Clock_Tick), () => Haptics.selectionAsync()),
  light: () => feel(() => Android.Context_Click, () => Haptics.impactAsync(Impact.Light)),
  lift: () => feel(() => Android.Long_Press, () => Haptics.impactAsync(Impact.Medium)),
  done: () => feel(() => since(30, Android.Confirm, Android.Context_Click), () => Haptics.notificationAsync(Notification.Success)),
  strong: () => feel(() => since(30, Android.Confirm, Android.Long_Press), () => Haptics.impactAsync(Impact.Heavy)),
  warn: () => feel(() => since(30, Android.Reject, Android.Long_Press), () => Haptics.notificationAsync(Notification.Warning)),
};

export function achievementBeat() {
  const beats = ACHIEVEMENT_BEATS.map(({ kind, at }) => setTimeout(haptic[kind], at));
  return () => beats.forEach(clearTimeout);
}

let lastFeedback = 0;

export function feedback(event: FeedbackEvent) {
  const now = Date.now();
  if (now - lastFeedback < FEEDBACK_MIN_GAP_MS) return;
  lastFeedback = now;
  haptic[feedbackKind(event)]();
}
