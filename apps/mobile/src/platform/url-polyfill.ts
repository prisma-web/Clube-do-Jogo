import { Platform } from 'react-native';
import { setupURLPolyfill } from 'react-native-url-polyfill';

export function setupNativeUrlPolyfill() {
  if (Platform.OS !== 'web') setupURLPolyfill();
}
