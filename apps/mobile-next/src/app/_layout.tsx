import '../global.css';
import { Stack } from 'expo-router';
import { useThemeSync } from '@/theme';

export default function RootLayout() {
  useThemeSync();
  return <Stack screenOptions={{ headerShown: false }} />;
}
