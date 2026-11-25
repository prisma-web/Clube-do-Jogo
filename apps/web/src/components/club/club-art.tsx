"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { clubArt, type ClubArtSource } from "@/lib/club-art";
import { cn } from "@/lib/utils";

/**
 * The placeholder arts of a club without a photo: original, game-themed compositions drawn as one
 * inline SVG each (no filters, no images), 320×180 and cropped to any frame (`slice`), with the motif
 * near the middle so a square crop (`ClubMark`) still reads. Flat color fields and graphic shapes, at
 * most a subtle tonal band of the same hue; no purple and nothing tied to the theme's accent. Their
 * palettes are fixed, like a photo's: text never sits on them directly, only on a dark veil.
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
    draw: () => (
      <>
        {/* Flat night sky, a striped sun, a grid floor: two blues, one orange. */}
        <rect width="320" height="112" fill="#12304a" />
        {STARS.slice(0, 12).map(([x, y, r]) => (
          <rect key={`${x}-${y}`} x={x} y={y * 0.8} width={r * 2} height={r * 2} fill="#d7e8f5" opacity="0.7" />
        ))}
        <g fill="#f29e2e">
          <path d="M110 104a50 50 0 0 1 100 0z" />
        </g>
        <g fill="#12304a">
          {[70, 80, 89, 97].map((y, index) => (
            <rect key={y} x="100" y={y} width="120" height={2 + index * 1.5} />
          ))}
        </g>
        <rect y="104" width="320" height="76" fill="#0b2033" />
        <g stroke="#3cb4a4" strokeWidth="1.4">
          {[108, 114, 123, 136, 154, 178].map((y) => (
            <line key={y} x1="0" y1={y} x2="320" y2={y} />
          ))}
          {Array.from({ length: 17 }, (_, index) => index - 8).map((step) => (
            <line key={step} x1={160 + step * 7} y1="104" x2={160 + step * 64} y2="180" />
          ))}
        </g>
        <rect y="102.5" width="320" height="3" fill="#f29e2e" />
      </>
    ),
  },
  {
    name: "Controle",
    draw: () => (
      <>
        <rect width="320" height="180" fill="#0f6e66" />
        <path d="M0 180L320 60V180z" fill="#0c625b" />
        <g stroke="#7fd6c8" strokeWidth="3" strokeLinecap="round" opacity="0.45">
          {[[28, 30], [276, 24], [300, 150], [24, 150], [62, 96]].map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x - 6} ${y}h12M${x} ${y - 6}v12`} />
          ))}
        </g>
        <g transform="translate(160 92) rotate(-10) translate(-118 -52)">
          <path
            d="M44 0h148a44 44 0 0 1 42 31l10 42a26 26 0 0 1-45 23l-23-26H60L37 96A26 26 0 0 1-8 73l10-42A44 44 0 0 1 44 0z"
            fill="#0a4a45"
            transform="translate(6 8)"
          />
          <path
            d="M44 0h148a44 44 0 0 1 42 31l10 42a26 26 0 0 1-45 23l-23-26H60L37 96A26 26 0 0 1-8 73l10-42A44 44 0 0 1 44 0z"
            fill="#f2efe6"
          />
          <path d="M44 26h12v12h12v12H56v12H44V50H32V38h12z" fill="#1f2a2a" />
          <circle cx="176" cy="30" r="8" fill="#f2a516" />
          <circle cx="196" cy="46" r="8" fill="#e5484d" />
          <circle cx="156" cy="46" r="8" fill="#2f7fd1" />
          <circle cx="176" cy="62" r="8" fill="#3f9c4a" />
          <rect x="98" y="34" width="16" height="6" rx="3" fill="#b9c4c0" />
          <rect x="122" y="34" width="16" height="6" rx="3" fill="#b9c4c0" />
        </g>
      </>
    ),
  },
  {
    name: "Dados",
    draw: () => {
      const die = (x: number, y: number, angle: number, pips: Array<[number, number]>) => (
        <g transform={`translate(${x} ${y}) rotate(${angle})`}>
          <rect x="-24" y="-20" width="56" height="56" rx="12" fill="#7a2a0c" />
          <rect x="-28" y="-28" width="56" height="56" rx="12" fill="#fbf4ea" />
          {pips.map(([px, py]) => (
            <circle key={`${px}-${py}`} cx={px} cy={py} r="5" fill="#2a1a12" />
          ))}
        </g>
      );
      return (
        <>
          <rect width="320" height="180" fill="#c2501d" />
          <g fill="none" stroke="#d76a33" strokeWidth="10">
            <circle cx="276" cy="28" r="44" />
            <circle cx="276" cy="28" r="74" />
            <circle cx="36" cy="176" r="40" />
          </g>
          {die(112, 92, -16, [[-14, -14], [0, 0], [14, 14]])}
          {die(186, 74, 14, [[-14, -14], [14, -14], [-14, 14], [14, 14], [0, 0]])}
          {die(238, 128, -6, [[-14, -14], [14, 14]])}
        </>
      );
    },
  },
  {
    name: "Pixels",
    draw: () => (
      <>
        {/* Sky in flat bands, as an 8-bit background would draw it. */}
        <rect width="320" height="180" fill="#5aa7d8" />
        <rect width="320" height="40" fill="#4a97cb" />
        <rect width="320" height="16" fill="#3d88bd" />
        <g>{pixels(["..####..", ".######.", "########"], 30, 44, 6, "#f4f8fb")}</g>
        <g>{pixels(["...###...", ".#######.", "#########"], 214, 62, 5, "#f4f8fb")}</g>
        {pixels([".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."], 136, 46, 7, "#e5484d")}
        {pixels(["..##..", ".#..#.", "#.##.#", "#.##.#", ".#..#.", "..##.."], 262, 20, 4, "#f2b705")}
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
          "#3f9c4a",
        )}
        <rect y="162" width="320" height="18" fill="#8a5a2b" />
        {pixels(["#...#...#...#...#...#...#...#...#...#...#...#...#...#...#...#..."], 0, 168, 5, "#6f4520")}
      </>
    ),
  },
  {
    name: "Cartuchos",
    draw: () => {
      const cartridge = (x: number, y: number, angle: number, body: string, label: string) => (
        <g transform={`translate(${x} ${y}) rotate(${angle})`}>
          <path d="M-34-46h68v76h-6v12h-56v-12h-6z" fill="#1f4d2a" transform="translate(5 6)" />
          <path d="M-34-46h68v76h-6v12h-56v-12h-6z" fill={body} />
          <rect x="-24" y="-34" width="48" height="40" rx="3" fill={label} />
          <path d="M-16-22h32M-16-14h22" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
          <path d="M-24-42h48" stroke="#000" strokeWidth="2" opacity="0.15" />
          <path d="M-20 36v4M-12 36v4M-4 36v4M4 36v4M12 36v4M20 36v4" stroke="#9a7b1c" strokeWidth="3" />
        </g>
      );
      return (
        <>
          <rect width="320" height="180" fill="#2f6b3a" />
          <g stroke="#3a7a45" strokeWidth="9">
            {Array.from({ length: 12 }, (_, index) => (
              <line key={index} x1={index * 34 - 60} y1="0" x2={index * 34 + 30} y2="180" />
            ))}
          </g>
          {cartridge(104, 96, -16, "#d6d3cc", "#1f4e9c")}
          {cartridge(216, 96, 14, "#f2c230", "#c8322b")}
          {cartridge(160, 86, 0, "#efece6", "#1d8a99")}
        </>
      );
    },
  },
  {
    name: "Constelação",
    draw: () => (
      <>
        <rect width="320" height="180" fill="#0e1d33" />
        {STARS.map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#dce8f5" opacity="0.85" />
        ))}
        <path d="M40 120L78 86 118 100 150 60 190 74 214 40" fill="none" stroke="#9cc3e6" strokeWidth="1.2" opacity="0.6" />
        {[[40, 120], [78, 86], [118, 100], [150, 60], [190, 74], [214, 40]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3" fill="#fff" />
        ))}
        <g transform="translate(252 112)">
          <circle r="30" fill="#e3a23b" />
          <path d="M0-30a30 30 0 0 1 0 60a40 40 0 0 0 0-60z" fill="#c98526" />
          <ellipse rx="52" ry="11" fill="none" stroke="#f3e3c2" strokeWidth="4" transform="rotate(-18)" />
          <path d="M-30 4a30 30 0 0 0 60 0" fill="#e3a23b" transform="rotate(-18)" />
        </g>
      </>
    ),
  },
  {
    name: "Tabuleiro",
    draw: () => {
      const pawn = (x: number, y: number, fill: string) => (
        <g transform={`translate(${x} ${y})`}>
          <ellipse cy="2" rx="13" ry="5" fill="#6b3a10" opacity="0.45" />
          <path d="M-11 0q0-6 6-8l1-12h8l1 12q6 2 6 8z" fill={fill} />
          <circle cy="-26" r="8" fill={fill} />
          <circle cx="-3" cy="-29" r="2.5" fill="#fff" opacity="0.5" />
        </g>
      );
      return (
        <>
          <rect width="320" height="180" fill="#d1842c" />
          <rect y="120" width="320" height="60" fill="#c5782a" />
          <g transform="translate(160 100) scale(1 0.55) rotate(45)">
            <rect x="-62" y="-62" width="124" height="124" fill="#7a4512" transform="translate(6 6)" />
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
                  fill={(column + row) % 2 ? "#8c4f17" : "#f6ead2"}
                />
              );
            })}
          </g>
          {pawn(132, 92, "#1f4e9c")}
          {pawn(186, 112, "#c8322b")}
          {pawn(204, 82, "#2f7d3b")}
        </>
      );
    },
  },
  {
    name: "Arcade",
    draw: (id) => (
      <>
        <defs>
          <pattern id={id("dots")} width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="2" fill="#c98f12" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="#f2c230" />
        <rect width="320" height="180" fill={`url(#${id("dots")})`} opacity="0.5" />
        <g transform="translate(0 10)">
          <rect x="70" y="104" width="180" height="40" rx="10" fill="#1c1c1e" />
          <rect x="70" y="100" width="180" height="36" rx="10" fill="#38383a" />
          <ellipse cx="120" cy="112" rx="22" ry="8" fill="#1c1c1e" />
          <rect x="116" y="58" width="8" height="54" rx="4" fill="#a1a1a6" />
          <circle cx="120" cy="54" r="17" fill="#d93a2f" />
          <circle cx="114" cy="48" r="5" fill="#fff" opacity="0.45" />
          {[
            [176, "#2f7fd1"],
            [204, "#3f9c4a"],
            [232, "#d93a2f"],
          ].map(([x, color]) => (
            <g key={x as number}>
              <ellipse cx={x as number} cy="118" rx="11" ry="5" fill="#1c1c1e" />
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
        <rect width="320" height="180" fill="#f1e6d0" />
        <path d="M0 60q20-24 40 0t40 0 40 0 40 0" fill="none" stroke="#1d1d1f" strokeWidth="6" strokeLinecap="round" transform="translate(16 -20)" />
        <path d="M200 150q20-24 40 0t40 0 40 0" fill="none" stroke="#17a398" strokeWidth="6" strokeLinecap="round" transform="translate(-20 10)" />
        <path d="M232 22l30 52h-60z" fill="none" stroke="#e4572e" strokeWidth="6" strokeLinejoin="round" />
        <path d="M44 112l22 38H22z" fill="#e4572e" />
        <circle cx="160" cy="92" r="34" fill="#17a398" />
        <circle cx="172" cy="80" r="34" fill="none" stroke="#1d1d1f" strokeWidth="5" />
        <rect x="270" y="96" width="30" height="30" fill="#f2c14e" transform="rotate(18 285 111)" />
        <path d="M92 150l10-10 10 10 10-10 10 10 10-10" fill="none" stroke="#2f6fb5" strokeWidth="4" strokeLinejoin="round" />
        {Array.from({ length: 16 }, (_, index) => (
          <circle key={index} cx={110 + (index % 4) * 10} cy={18 + Math.floor(index / 4) * 10} r="2.2" fill="#1d1d1f" />
        ))}
      </>
    ),
  },
  {
    name: "Fichas",
    draw: () => {
      const stack = (x: number, y: number, count: number) => (
        <g>
          {Array.from({ length: count }, (_, index) => (
            <g key={index} transform={`translate(${x} ${y - index * 9})`}>
              <ellipse cy="5" rx="24" ry="9" fill="#9a5b12" />
              <ellipse rx="24" ry="9" fill="#f2b52c" />
              <ellipse rx="15" ry="5" fill="none" stroke="#b8741a" strokeWidth="2" />
            </g>
          ))}
        </g>
      );
      return (
        <>
          <rect width="320" height="180" fill="#0f5a5e" />
          <rect y="136" width="320" height="44" fill="#0c4c50" />
          {[
            [48, 36], [276, 44], [228, 22], [70, 120], [292, 110],
          ].map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x} ${y - 8}l2.5 5.5 5.5 2.5-5.5 2.5-2.5 5.5-2.5-5.5-5.5-2.5 5.5-2.5z`} fill="#f6dc9a" />
          ))}
          {stack(116, 140, 4)}
          {stack(166, 146, 7)}
          {stack(214, 138, 3)}
          <g transform="translate(244 84) rotate(20)">
            <circle r="20" fill="#9a5b12" transform="translate(2 3)" />
            <circle r="20" fill="#f4c544" />
            <circle r="13" fill="none" stroke="#b8741a" strokeWidth="2.5" />
            <path d="M0-7l2 4.5 5 .7-3.6 3.5.9 5L0 4.3-4.3 6.7l.9-5-3.6-3.5 5-.7z" fill="#b8741a" />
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
    // A file in the media bucket (image_url) or, before it existed, a data URL.
    .select("image_data_url, image_url")
    .eq("club_id", clubId)
    .maybeSingle()
    .then(
      ({ data, error }) => {
        const stored = error ? null : data?.image_url || data?.image_data_url;
        const url = typeof stored === "string" ? stored : null;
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
 * The club's uploaded photo (a media URL or a data URL), or null while it loads and when there is none. One request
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
