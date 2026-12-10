import { useSegments } from 'expo-router';

export function useOnTabs(): boolean {
  const segments = useSegments();
  return segments[0] === '(tabs)';
}
