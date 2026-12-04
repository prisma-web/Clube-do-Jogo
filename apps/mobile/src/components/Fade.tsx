import { View } from 'react-native';
import { fadeImage } from './fade-core';

export function Fade({ color, height }: { color: string; height: number }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height, experimental_backgroundImage: fadeImage(color) }}
    />
  );
}
