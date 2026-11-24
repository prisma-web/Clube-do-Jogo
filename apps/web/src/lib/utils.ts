import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
import { formatMonth, formatShortDate } from "@clube-do-jogo/domain";
import type { ClubCycle } from "./types";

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

// tailwind-merge has to know the design-system tokens (styles/tokens.css): without them it takes
// `text-headline` for a text color and drops `text-accent-fg` next to it (unreadable filled buttons
// in the light themes), and it does not see `rounded-card` as a radius.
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

export function formatCycle(cycles: readonly ClubCycle[], key: string) {
  const ordered = [...cycles].sort((a, b) => a.month.localeCompare(b.month));
  const index = ordered.findIndex((c) => c.month === key);
  const cycle = ordered[index];
  return cycle?.id
    ? `Ciclo ${index + 1}${cycle.started_at ? ` · ${formatShortDate(cycle.started_at)}` : ""}`
    : formatMonth(key);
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

export function initials(name?: string | null) {
  return (name || "Membro")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export function formatFinishedCount(count: number) {
  return `${count} ${count === 1 ? "Finalizou" : "Finalizaram"}`;
}
