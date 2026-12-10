import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

export { formatCycle } from "@clube-do-jogo/domain";

export {
  formatDate,
  formatDateTime,
  formatMonth,
  formatShortDate,
  formatTime,
  isPastMonth,
  monthKey,
  shiftMonth,
} from '@clube-do-jogo/domain';

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "large-title",
        "title1",
        "title2",
        "title3",
        "headline",
        "body",
        "callout",
        "subhead",
        "footnote",
        "caption",
        "caption2",
      ],
      radius: ["control", "card", "sheet"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function youtubeEmbedUrl(url?: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const videoId = parsed.hostname.includes("youtu.be")
      ? parsed.pathname.slice(1)
      : (parsed.searchParams.get("v") ?? parsed.pathname.split("/").pop());
    return videoId
      ? `https://www.youtube-nocookie.com/embed/${videoId}?enablejsapi=1&playsinline=1&rel=0`
      : null;
  } catch {
    return null;
  }
}

export { initials } from "@clube-do-jogo/domain";

