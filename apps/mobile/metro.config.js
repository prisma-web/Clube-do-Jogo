const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);
const supabaseStub = path.join(__dirname, 'src/platform/supabase-js.cloudflare.ts');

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

const cloudflareBuild = Boolean(process.env.EXPO_PUBLIC_CF_API_URL?.trim() && process.env.EXPO_PUBLIC_NEON_DATA_API_URL?.trim());
const { resolveRequest } = config.resolver;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = resolveRequest ?? context.resolveRequest;
  if (cloudflareBuild && !context.dev && moduleName === '@supabase/supabase-js') return { type: 'sourceFile', filePath: supabaseStub };
  return resolve(context, moduleName, platform);
};

module.exports = withUniwindConfig(config, {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
  extraThemes: require('./src/theme/theme-ids.generated.json'),
  polyfills: { rem: 17 },
});
