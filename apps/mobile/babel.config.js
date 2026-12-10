module.exports = (api) => {
  api.cache(true);
  const sources = (file) => file.includes('/apps/mobile/');
  return { presets: [['babel-preset-expo', { 'react-compiler': { sources } }]] };
};
