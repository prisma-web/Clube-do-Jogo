import { Platform } from 'react-native';
import { setupURLPolyfill } from 'react-native-url-polyfill';

// Hermes ships a partial URL, so native needs the polyfill. Browsers already have a complete one,
// and the polyfill's parser breaks there (its punycode dependency resolves to an ES module).
export function setupNativeUrlPolyfill() {
  if (Platform.OS !== 'web') setupURLPolyfill();
}
