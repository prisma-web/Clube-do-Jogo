import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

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
  warn: () => feel(() => since(30, Android.Reject, Android.Long_Press), () => Haptics.notificationAsync(Notification.Warning)),
};
