"use client";
import type { CSSProperties, ImgHTMLAttributes } from "react";
import { packGeometry } from "@/lib/catalog-cover";

type ImageProps = Pick<ImgHTMLAttributes<HTMLImageElement>, "loading" | "decoding" | "fetchPriority">;

/**
 * Paired release as one pack: each edition's cover fills a slanted slice of the frame,
 * centered on its own middle (where box art keeps the logo), with a thin light rule between
 * slices. Works for two to five editions and any frame ratio.
 */
export function GameCoverPack({
  covers,
  label,
  className,
  style,
  onFail,
  ...image
}: {
  covers: readonly string[];
  label: string;
  className?: string;
  style?: CSSProperties;
  /** One edition failed to load: the caller falls back to the single cover. */
  onFail: () => void;
} & ImageProps) {
  const { slices, separators } = packGeometry(covers.length);
  return (
    <div
      role="img"
      aria-label={label}
      data-cover="pack"
      className={`relative isolate overflow-hidden bg-zinc-950 ${className || ""}`}
      style={style}
    >
      {slices.map((slice, index) => (
        <span
          key={covers[index]}
          aria-hidden="true"
          className="absolute inset-0"
          style={{ clipPath: slice.polygon }}
        >
          <img
            src={covers[index]}
            alt=""
            loading={image.loading || "lazy"}
            decoding={image.decoding || "async"}
            fetchPriority={image.fetchPriority}
            onError={onFail}
            className="absolute top-0 h-full w-auto max-w-none object-cover"
            style={{
              left: `${slice.center}%`,
              minWidth: `${slice.minWidth}%`,
              transform: "translateX(-50%)",
            }}
          />
        </span>
      ))}
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full"
      >
        {separators.map((line) => (
          <g key={line.top}>
            {/* Soft shadow on the covered side, then the light rule itself. */}
            <line
              x1={line.top + 0.9}
              y1="0"
              x2={line.bottom + 0.9}
              y2="100"
              stroke="black"
              strokeOpacity="0.4"
              strokeWidth="5"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={line.top}
              y1="0"
              x2={line.bottom}
              y2="100"
              stroke="white"
              strokeOpacity="0.85"
              strokeWidth="1.25"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      </svg>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-white/5"
      />
    </div>
  );
}
