import { privateAddress } from "./policy.mjs";

export const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/;
export const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
export const oembedUrl = (id) =>
  `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl(id))}&format=json`;
export const thumbnailUrl = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

export function youtubeId(raw) {
  try {
    const u = new URL(raw), host = u.hostname.replace(/^(www|m)\./, "");
    const id = host === "youtu.be" ? u.pathname.slice(1)
      : ["youtube.com", "youtube-nocookie.com"].includes(host)
        ? (u.pathname === "/watch" ? u.searchParams.get("v") : /^\/(?:embed|shorts|v)\/([\w-]+)$/.exec(u.pathname)?.[1])
        : null;
    return /^[\w-]{11}$/.test(id || "") ? id : null;
  } catch { return null; }
}

export const blockedHere = (addresses) =>
  addresses.length > 0 && addresses.every((a) => privateAddress(a.address));

export function proxyOembedUrl(raw) {
  const u = new URL(raw);
  if (!YOUTUBE_HOST.test(u.hostname) || u.pathname !== "/oembed") return null;
  const target = u.searchParams.get("url");
  return target && youtubeId(target)
    ? `https://noembed.com/embed?url=${encodeURIComponent(watchUrl(youtubeId(target)))}`
    : null;
}

export function parseProxyOembed(bytes) {
  const data = JSON.parse(bytes.toString());
  if (data.error || typeof data.title !== "string" || !data.title.trim())
    throw new Error(`www.youtube.com: oEmbed ${data.error || "sem título"} (via noembed.com)`);
  return { ...data, oembedVia: "noembed.com" };
}
