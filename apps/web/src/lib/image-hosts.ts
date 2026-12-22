import { mediaOrigins } from "./media-config";

function originOf(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function publicImageOrigins(): string[] {
  return [
    "https://images.igdb.com",
    "https://images.unsplash.com",
    "https://lh3.googleusercontent.com",
    "https://cdn.discordapp.com",
    "https://avatars.githubusercontent.com",
    "https://i.ytimg.com",
    "https://raw.githubusercontent.com",
    originOf(process.env.CATALOG_MEDIA_PUBLIC_URL),
    ...mediaOrigins(),
  ].filter((origin): origin is string => Boolean(origin));
}
