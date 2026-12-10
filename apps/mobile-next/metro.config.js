const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

module.exports = withUniwindConfig(getDefaultConfig(__dirname), {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
  extraThemes: ['original', 'deluxe', 'retro-tech', 'peaceful-island', 'luminous-grove', 'cosmic-campfire'],
  polyfills: { rem: 17 },
});
