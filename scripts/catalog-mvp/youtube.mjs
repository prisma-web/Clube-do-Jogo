// YouTube metadata without a YouTube API key. Some machines block youtube.com on purpose
// (hosts file / DNS sinkhole answering 0.0.0.0 and ::). The block is respected: nothing
// here resolves YouTube through another resolver or a pinned address. The same public
// oEmbed document is read through noembed.com instead, and i.ytimg.com (thumbnails)
// confirms that a video ID exists.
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

/** True when every answer is unroutable: the host is blocked here, not merely slow. */
export const blockedHere = (addresses) =>
  addresses.length > 0 && addresses.every((a) => privateAddress(a.address));

/** noembed.com URL for a YouTube oEmbed request URL, or null when it is not one. */
export function proxyOembedUrl(raw) {
  const u = new URL(raw);
  if (!YOUTUBE_HOST.test(u.hostname) || u.pathname !== "/oembed") return null;
  const target = u.searchParams.get("url");
  return target && youtubeId(target)
    ? `https://noembed.com/embed?url=${encodeURIComponent(watchUrl(youtubeId(target)))}`
    : null;
}

/** noembed answers HTTP 200 with `{error}` for missing or non-embeddable videos. */
export function parseProxyOembed(bytes) {
  const data = JSON.parse(bytes.toString());
  if (data.error || typeof data.title !== "string" || !data.title.trim())
    throw new Error(`www.youtube.com: oEmbed ${data.error || "sem título"} (via noembed.com)`);
  return { ...data, oembedVia: "noembed.com" };
}
