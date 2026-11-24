"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { clubArt, type ClubArtSource } from "@/lib/club-art";
import { cn } from "@/lib/utils";

/**
 * The placeholder arts of a club without a photo: original, game-themed compositions drawn as one
 * inline SVG each (no filters, no images), 320×180 and cropped to any frame (`slice`), with the motif
 * near the middle so a square crop (`ClubMark`) still reads. Their palettes are fixed, like a photo's:
 * text never sits on them directly, only on the dark veil `ClubCover` adds.
 */

type Draw = (id: (name: string) => string) => React.ReactNode;

/** Blocky drawings: each "#" of a row is one square of `size`. */
function pixels(rows: string[], x: number, y: number, size: number, fill: string) {
  return rows.flatMap((row, line) =>
    [...row].map((cell, column) =>
      cell === "#" ? (
        <rect key={`${line}-${column}`} x={x + column * size} y={y + line * size} width={size} height={size} fill={fill} />
      ) : null,
    ),
  );
}

const STARS: Array<[number, number, number]> = [
  [18, 22, 1.2], [44, 60, 0.8], [70, 18, 1.4], [96, 44, 0.9], [122, 12, 1], [150, 30, 0.7], [182, 16, 1.3],
  [206, 52, 0.8], [236, 22, 1.1], [262, 40, 0.9], [290, 14, 1.4], [306, 58, 0.8], [30, 98, 0.9], [276, 96, 1],
  [12, 140, 1.2], [58, 156, 0.8], [300, 150, 1.1], [248, 168, 0.8], [110, 164, 1], [196, 150, 0.7],
];

export const CLUB_ARTS: ReadonlyArray<{ name: string; draw: Draw }> = [
  {
    name: "Fliperama",
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={id("sky")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#140a35" />
            <stop offset="0.55" stopColor="#4c1a6e" />
            <stop offset="1" stopColor="#c2367f" />
          </linearGradient>
          <linearGradient id={id("sun")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffd56b" />
            <stop offset="1" stopColor="#ff4f9a" />
          </linearGradient>
          <mask id={id("cut")}>
            <rect width="320" height="180" fill="#fff" />
            {[78, 88, 97, 105].map((y, index) => (
              <rect key={y} x="0" y={y} width="320" height={2 + index} fill="#000" />
            ))}
          </mask>
        </defs>
        <rect width="320" height="112" fill={`url(#${id("sky")})`} />
        {STARS.slice(0, 12).map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y * 0.8} r={r} fill="#fde7ff" opacity="0.8" />
        ))}
        <circle cx="160" cy="104" r="50" fill={`url(#${id("sun")})`} mask={`url(#${id("cut")})`} />
        <rect y="110" width="320" height="70" fill="#12052b" />
        <g stroke="#ff4fd8" strokeWidth="1.2" opacity="0.75">
          {[113, 118, 126, 138, 155, 178].map((y) => (
            <line key={y} x1="0" y1={y} x2="320" y2={y} />
          ))}
          {Array.from({ length: 17 }, (_, index) => index - 8).map((step) => (
            <line key={step} x1={160 + step * 7} y1="110" x2={160 + step * 64} y2="180" />
          ))}
        </g>
        <line x1="0" y1="110" x2="320" y2="110" stroke="#ffd56b" strokeWidth="1.5" />
      </>
    ),
  },
  {
    name: "Controle",
    draw: (id) => (
      <>
        <defs>
          <radialGradient id={id("bg")} cx="0.3" cy="0.2" r="1">
            <stop offset="0" stopColor="#14b8a6" />
            <stop offset="1" stopColor="#053b3a" />
          </radialGradient>
        </defs>
        <rect width="320" height="180" fill={`url(#${id("bg")})`} />
        <g fill="#5eead4" opacity="0.28">
          {[[28, 30], [276, 24], [300, 150], [24, 150], [250, 92], [62, 96]].map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x - 6} ${y}h12M${x} ${y - 6}v12`} stroke="#5eead4" strokeWidth="3" strokeLinecap="round" />
          ))}
        </g>
        <g transform="translate(160 92) rotate(-10) translate(-118 -52)">
          <path
            d="M44 0h148a44 44 0 0 1 42 31l10 42a26 26 0 0 1-45 23l-23-26H60L37 96A26 26 0 0 1-8 73l10-42A44 44 0 0 1 44 0z"
            fill="#0d2f2e"
            opacity="0.45"
            transform="translate(6 8)"
          />
          <path
            d="M44 0h148a44 44 0 0 1 42 31l10 42a26 26 0 0 1-45 23l-23-26H60L37 96A26 26 0 0 1-8 73l10-42A44 44 0 0 1 44 0z"
            fill="#e6fffb"
          />
          <path d="M44 26h12v12h12v12H56v12H44V50H32V38h12z" fill="#134e4a" />
          <circle cx="176" cy="30" r="8" fill="#f59e0b" />
          <circle cx="196" cy="46" r="8" fill="#ec4899" />
          <circle cx="156" cy="46" r="8" fill="#3b82f6" />
          <circle cx="176" cy="62" r="8" fill="#84cc16" />
          <rect x="98" y="34" width="16" height="6" rx="3" fill="#99f6e4" />
          <rect x="122" y="34" width="16" height="6" rx="3" fill="#99f6e4" />
        </g>
      </>
    ),
  },
  {
    name: "Dados",
    draw: (id) => {
      const die = (x: number, y: number, angle: number, pips: Array<[number, number]>, fill: string) => (
        <g transform={`translate(${x} ${y}) rotate(${angle})`}>
          <rect x="-26" y="-22" width="56" height="56" rx="12" fill="#3b0a0a" opacity="0.35" />
          <rect x="-28" y="-28" width="56" height="56" rx="12" fill={fill} />
          {pips.map(([px, py]) => (
            <circle key={`${px}-${py}`} cx={px} cy={py} r="5" fill="#7f1d1d" />
          ))}
        </g>
      );
      return (
        <>
          <defs>
            <linearGradient id={id("bg")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#7f1d1d" />
              <stop offset="1" stopColor="#f97316" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#${id("bg")})`} />
          <circle cx="270" cy="30" r="70" fill="#fdba74" opacity="0.18" />
          <circle cx="40" cy="170" r="60" fill="#450a0a" opacity="0.25" />
          {die(112, 92, -16, [[-14, -14], [0, 0], [14, 14]], "#fff7ed")}
          {die(186, 74, 14, [[-14, -14], [14, -14], [-14, 14], [14, 14], [0, 0]], "#fef3c7")}
          {die(238, 128, -6, [[-14, -14], [14, 14]], "#ffedd5")}
          <path d="M60 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#fff7ed" opacity="0.8" />
          <path d="M276 72l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff7ed" opacity="0.7" />
        </>
      );
    },
  },
  {
    name: "Pixels",
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={id("bg")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1e3a8a" />
            <stop offset="1" stopColor="#60a5fa" />
          </linearGradient>
        </defs>
        <rect width="320" height="180" fill={`url(#${id("bg")})`} />
        <g opacity="0.9">{pixels(["..####..", ".######.", "########"], 30, 34, 6, "#eff6ff")}</g>
        <g opacity="0.7">{pixels(["...###...", ".#######.", "#########"], 214, 56, 5, "#eff6ff")}</g>
        {pixels([".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."], 136, 46, 7, "#f43f5e")}
        {pixels(["..##..", ".#..#.", "#.##.#", "#.##.#", ".#..#.", "..##.."], 262, 18, 4, "#facc15")}
        {pixels(
          [
            "..............................######..........................",
            "......########..............##########.................######.",
            "....############..........##############.............##########",
            "..################......##################.........############",
            "####################..######################....###############",
            "################################################################",
          ],
          0,
          132,
          5,
          "#22c55e",
        )}
        <rect y="162" width="320" height="18" fill="#15803d" />
        {pixels(["#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#."], 0, 162, 5, "#166534")}
      </>
    ),
  },
  {
    name: "Cartuchos",
    draw: (id) => {
      const cartridge = (x: number, y: number, angle: number, body: string, label: string) => (
        <g transform={`translate(${x} ${y}) rotate(${angle})`}>
          <path d="M-34-46h68v76h-6v12h-56v-12h-6z" fill="#052e16" opacity="0.3" transform="translate(5 6)" />
          <path d="M-34-46h68v76h-6v12h-56v-12h-6z" fill={body} />
          <rect x="-24" y="-34" width="48" height="40" rx="3" fill={label} />
          <path d="M-16-22h32M-16-14h22" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
          <path d="M-24-42h48" stroke="#000" strokeWidth="2" opacity="0.15" />
          <path d="M-20 36v4M-12 36v4M-4 36v4M4 36v4M12 36v4M20 36v4" stroke="#a16207" strokeWidth="3" />
        </g>
      );
      return (
        <>
          <defs>
            <linearGradient id={id("bg")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#14532d" />
              <stop offset="1" stopColor="#65a30d" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#${id("bg")})`} />
          <g stroke="#bef264" strokeWidth="1" opacity="0.18">
            {Array.from({ length: 12 }, (_, index) => (
              <line key={index} x1={index * 30 - 60} y1="0" x2={index * 30 + 30} y2="180" />
            ))}
          </g>
          {cartridge(104, 96, -16, "#d1d5db", "#7c3aed")}
          {cartridge(216, 96, 14, "#fde047", "#dc2626")}
          {cartridge(160, 86, 0, "#f3f4f6", "#0ea5e9")}
        </>
      );
    },
  },
  {
    name: "Constelação",
    draw: (id) => (
      <>
        <defs>
          <radialGradient id={id("bg")} cx="0.7" cy="0.3" r="0.9">
            <stop offset="0" stopColor="#312e81" />
            <stop offset="1" stopColor="#070a1f" />
          </radialGradient>
          <linearGradient id={id("planet")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f0abfc" />
            <stop offset="1" stopColor="#6d28d9" />
          </linearGradient>
        </defs>
        <rect width="320" height="180" fill={`url(#${id("bg")})`} />
        {STARS.map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#e0e7ff" opacity="0.85" />
        ))}
        <path d="M40 120L78 86 118 100 150 60 190 74 214 40" fill="none" stroke="#a5b4fc" strokeWidth="1.2" opacity="0.6" />
        {[[40, 120], [78, 86], [118, 100], [150, 60], [190, 74], [214, 40]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3" fill="#fff" />
        ))}
        <g transform="translate(252 112)">
          <circle r="30" fill={`url(#${id("planet")})`} />
          <ellipse rx="52" ry="11" fill="none" stroke="#fde68a" strokeWidth="4" transform="rotate(-18)" opacity="0.9" />
          <path d="M-30 4a30 30 0 0 0 60 0" fill={`url(#${id("planet")})`} transform="rotate(-18)" />
        </g>
      </>
    ),
  },
  {
    name: "Tabuleiro",
    draw: (id) => {
      const pawn = (x: number, y: number, fill: string) => (
        <g transform={`translate(${x} ${y})`}>
          <ellipse cy="2" rx="13" ry="5" fill="#451a03" opacity="0.3" />
          <path d="M-11 0q0-6 6-8l1-12h8l1 12q6 2 6 8z" fill={fill} />
          <circle cy="-26" r="8" fill={fill} />
          <circle cx="-3" cy="-29" r="2.5" fill="#fff" opacity="0.5" />
        </g>
      );
      return (
        <>
          <defs>
            <linearGradient id={id("bg")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#92400e" />
              <stop offset="1" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#${id("bg")})`} />
          <g transform="translate(160 100) scale(1 0.55) rotate(45)">
            <rect x="-62" y="-62" width="124" height="124" fill="#451a03" opacity="0.35" transform="translate(6 6)" />
            {Array.from({ length: 36 }, (_, index) => {
              const column = index % 6;
              const row = Math.floor(index / 6);
              return (
                <rect
                  key={index}
                  x={-60 + column * 20}
                  y={-60 + row * 20}
                  width="20"
                  height="20"
                  fill={(column + row) % 2 ? "#b45309" : "#fef3c7"}
                />
              );
            })}
          </g>
          {pawn(132, 92, "#1d4ed8")}
          {pawn(186, 112, "#be123c")}
          {pawn(204, 82, "#15803d")}
        </>
      );
    },
  },
  {
    name: "Arcade",
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={id("bg")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fde047" />
            <stop offset="1" stopColor="#f97316" />
          </linearGradient>
          <pattern id={id("dots")} width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="2" fill="#9a3412" opacity="0.22" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill={`url(#${id("bg")})`} />
        <rect width="320" height="180" fill={`url(#${id("dots")})`} />
        <g transform="translate(0 10)">
          <rect x="70" y="104" width="180" height="40" rx="10" fill="#1f2937" />
          <rect x="70" y="100" width="180" height="36" rx="10" fill="#374151" />
          <ellipse cx="120" cy="112" rx="22" ry="8" fill="#111827" />
          <rect x="116" y="58" width="8" height="54" rx="4" fill="#9ca3af" />
          <circle cx="120" cy="54" r="17" fill="#dc2626" />
          <circle cx="114" cy="48" r="5" fill="#fff" opacity="0.45" />
          {[
            [176, "#2563eb"],
            [204, "#16a34a"],
            [232, "#e11d48"],
          ].map(([x, color]) => (
            <g key={x as number}>
              <ellipse cx={x as number} cy="118" rx="11" ry="5" fill="#111827" />
              <ellipse cx={x as number} cy="114" rx="11" ry="5" fill={color as string} />
            </g>
          ))}
        </g>
      </>
    ),
  },
  {
    name: "Memphis",
    draw: () => (
      <>
        <rect width="320" height="180" fill="#2e2a7a" />
        <path d="M0 60q20-24 40 0t40 0 40 0 40 0" fill="none" stroke="#fde047" strokeWidth="6" strokeLinecap="round" transform="translate(16 -20)" />
        <path d="M200 150q20-24 40 0t40 0 40 0" fill="none" stroke="#2dd4bf" strokeWidth="6" strokeLinecap="round" transform="translate(-20 10)" />
        <path d="M232 22l30 52h-60z" fill="none" stroke="#f472b6" strokeWidth="6" strokeLinejoin="round" />
        <path d="M44 112l22 38H22z" fill="#f472b6" />
        <circle cx="160" cy="92" r="34" fill="#2dd4bf" />
        <circle cx="172" cy="80" r="34" fill="none" stroke="#fde047" strokeWidth="5" />
        <rect x="270" y="96" width="30" height="30" fill="#fde047" transform="rotate(18 285 111)" />
        <path d="M92 150l10-10 10 10 10-10 10 10 10-10" fill="none" stroke="#a5b4fc" strokeWidth="4" strokeLinejoin="round" />
        {Array.from({ length: 16 }, (_, index) => (
          <circle key={index} cx={110 + (index % 4) * 10} cy={18 + Math.floor(index / 4) * 10} r="2.2" fill="#a5b4fc" />
        ))}
      </>
    ),
  },
  {
    name: "Fichas",
    draw: (id) => {
      const stack = (x: number, y: number, count: number) => (
        <g>
          {Array.from({ length: count }, (_, index) => (
            <g key={index} transform={`translate(${x} ${y - index * 9})`}>
              <ellipse cy="5" rx="24" ry="9" fill="#92400e" />
              <ellipse rx="24" ry="9" fill="#fbbf24" />
              <ellipse rx="15" ry="5" fill="none" stroke="#b45309" strokeWidth="2" />
            </g>
          ))}
        </g>
      );
      return (
        <>
          <defs>
            <radialGradient id={id("bg")} cx="0.5" cy="0.4" r="0.8">
              <stop offset="0" stopColor="#0891b2" />
              <stop offset="1" stopColor="#082f49" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#${id("bg")})`} />
          {[
            [48, 36], [276, 44], [228, 22], [70, 140], [292, 120],
          ].map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x} ${y - 8}l2.5 5.5 5.5 2.5-5.5 2.5-2.5 5.5-2.5-5.5-5.5-2.5 5.5-2.5z`} fill="#fde68a" />
          ))}
          {stack(116, 140, 4)}
          {stack(166, 146, 7)}
          {stack(214, 138, 3)}
          <g transform="translate(244 84) rotate(20)">
            <circle r="20" fill="#92400e" transform="translate(2 3)" />
            <circle r="20" fill="#fcd34d" />
            <circle r="13" fill="none" stroke="#b45309" strokeWidth="2.5" />
            <path d="M0-7l2 4.5 5 .7-3.6 3.5.9 5L0 4.3-4.3 6.7l.9-5-3.6-3.5 5-.7z" fill="#b45309" />
          </g>
        </>
      );
    },
  },
];

/** One placeholder art, filling its box (cropped from the middle). Decorative. */
export function ClubArtwork({ art, className }: { art: number; className?: string }) {
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const entry = CLUB_ARTS[art] || CLUB_ARTS[0];
  return (
    <svg
      aria-hidden
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      className={cn("block size-full", className)}
    >
      {entry.draw((name) => `${prefix}-${name}`)}
    </svg>
  );
}

// ---------------------------------------------------------------- the uploaded photo

type PictureEntry = { status: "loading" | "ready" | "missing"; url: string | null };
const pictures = new Map<string, PictureEntry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const pictureKey = (clubId: string, version: string) => `${clubId}:${version}`;

function loadPicture(clubId: string, version: string) {
  const key = pictureKey(clubId, version);
  if (pictures.has(key)) return;
  pictures.set(key, { status: "loading", url: null });
  void createClient()
    .from("club_pictures")
    .select("image_data_url")
    .eq("club_id", clubId)
    .maybeSingle()
    .then(
      ({ data, error }) => {
        const url = !error && typeof data?.image_data_url === "string" ? data.image_data_url : null;
        pictures.set(key, { status: url ? "ready" : "missing", url });
        emit();
      },
      () => {
        // Offline or refused: the art stands in; a later version (or reload) tries again.
        pictures.set(key, { status: "missing", url: null });
        emit();
      },
    );
}

/** Puts a picture just saved into the cache, so the new version shows without downloading it again. */
export function primeClubPicture(clubId: string, version: string, url: string) {
  pictures.set(pictureKey(clubId, version), { status: "ready", url });
  emit();
}

/**
 * The club's uploaded photo (a data URL), or null while it loads and when there is none. One request
 * per club and picture version for the whole tab, shared by every place that shows the club.
 */
export function useClubPicture(club: ClubArtSource | null | undefined) {
  const version = club?.pictureVersion || null;
  const key = club && version ? pictureKey(club.id, version) : null;
  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? pictures.get(key) : undefined),
    () => undefined,
  );
  const clubId = club?.id;
  useEffect(() => {
    if (clubId && version) loadPicture(clubId, version);
  }, [clubId, version]);
  return entry?.status === "ready" ? entry.url : null;
}

/**
 * The club's picture filling its box: the photo when there is one (the art shows while it loads), else
 * its placeholder art. `art` overrides the club's own (the settings preview). Decorative: the club's
 * name is always written next to or over it.
 */
export function ClubCover({
  club,
  art,
  picture,
  className,
}: {
  club: ClubArtSource;
  art?: number;
  /** A photo to show instead of the club's own (the settings preview); null hides the photo. */
  picture?: string | null;
  className?: string;
}) {
  const own = useClubPicture(picture === undefined ? club : null);
  const photo = picture === undefined ? own : picture;
  return (
    <span aria-hidden className={cn("relative block overflow-hidden bg-fill-3", className)}>
      <ClubArtwork art={art ?? clubArt(club)} className="absolute inset-0" />
      {photo && <img src={photo} alt="" className="absolute inset-0 size-full object-cover" />}
    </span>
  );
}
