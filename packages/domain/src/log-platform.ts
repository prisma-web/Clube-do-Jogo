export const LOG_PLATFORM_MAX_LENGTH = 80;

export type LogPlatformChoices = {
  options: string[];
  custom: string | null;
};

function clean(names: readonly (string | null | undefined)[] | null | undefined): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of names ?? []) {
    const text = (name ?? '').trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

export function logPlatformChoices({ gamePlatforms, owned, current }: {
  gamePlatforms: readonly (string | null | undefined)[] | null | undefined;
  owned?: readonly (string | null | undefined)[] | null;
  current?: string | null;
}): LogPlatformChoices {
  const own = new Set(clean(owned).map(name => name.toLowerCase()));
  const all = clean(gamePlatforms);
  const options = [...all.filter(name => own.has(name.toLowerCase())), ...all.filter(name => !own.has(name.toLowerCase()))];
  const value = (current ?? '').trim();
  const match = options.find(name => name.toLowerCase() === value.toLowerCase());
  return { options, custom: value && !match ? value : null };
}
