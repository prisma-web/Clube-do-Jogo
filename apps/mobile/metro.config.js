const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);

const nonInlinedRequires = [
  'React',
  'react',
  'react/jsx-dev-runtime',
  'react/jsx-runtime',
  'react-compiler-runtime',
  'react-native',
  'expo',
  'expo-asset',
  'expo-task-manager',
  'expo-router',
  'expo-splash-screen',
  'react-native-gesture-handler',
  'react-native-reanimated',
  'react-native-worklets',
  'uniwind',
  '@/theme',
  '@/platform',
  '@/platform/supabase',
  '@/shell/AuthGate',
];

config.transformer.getTransformOptions = async () => ({
  transform: { experimentalImportSupport: true, inlineRequires: true, nonInlinedRequires },
});

module.exports = withUniwindConfig(config, {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
  extraThemes: require('./src/theme/theme-ids.generated.json'),
  polyfills: { rem: 17 },
});
