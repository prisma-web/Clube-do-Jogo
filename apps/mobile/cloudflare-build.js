const secure = (value) => {
  const raw = value?.trim();
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash ? url.toString().replace(/\/+$/, '') : null;
};

const targetsCloudflare = (env) =>
  Boolean(secure(env.EXPO_PUBLIC_CF_API_URL) && secure(env.EXPO_PUBLIC_NEON_DATA_API_URL)?.endsWith('/rest/v1'));

module.exports = { targetsCloudflare };
