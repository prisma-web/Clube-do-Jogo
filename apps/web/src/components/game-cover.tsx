"use client";
import { useState, type ImgHTMLAttributes } from "react";
import {
  MAX_EDITIONS,
  MIN_EDITIONS,
  editionCoverUrls,
  parseLocalCover,
  shouldContain,
} from "@/lib/catalog-cover";
import { GameCoverPack } from "./game-cover-pack";

export type GameCoverEdition = { title: string; cover: string };

type GameCoverProps = ImgHTMLAttributes<HTMLImageElement> & {
  /**
   * Edition covers of a paired release (two to five). Optional: local catalog covers
   * already announce their editions in the URL, so plain `src` usages need nothing new.
   */
  editions?: readonly GameCoverEdition[] | null;
};
type Source = ImgHTMLAttributes<HTMLImageElement>["src"];

/**
 * Wide art stands on a polished surface: mirrored copies below (the floor) and above (the glass),
 * each fading away from the cover on an eased curve. A flipped box keeps the art's edge on its own
 * side next to the cover; the mask (drawn before the flip) is strongest on that side.
 */
function reflection(strength: number, reach: number, floor: boolean) {
  const a = (k: number) => `rgb(0 0 0 / ${(strength * k).toFixed(3)})`;
  const mask = `linear-gradient(${floor ? "to top" : "to bottom"}, ${a(1)} 0%, ${a(0.62)} ${reach * 0.22}%, ${a(0.32)} ${reach * 0.5}%, ${a(0.1)} ${reach * 0.78}%, transparent ${reach}%)`;
  return { maskImage: mask, WebkitMaskImage: mask };
}

/**
 * A game's cover in whatever frame the caller sizes with `className`.
 *
 * - Portrait art fills the frame as before.
 * - Landscape or square art is shown whole and sharp, standing on a polished surface: its reflection
 *   below (and a fainter one above, like glass) loses focus and fades with distance, over a dark
 *   glossy slot in the theme's surface color. A contact shadow and lit edges make it read as a box
 *   standing on glass.
 * - A paired release ("Ruby and Sapphire") is a pack of slanted edition covers.
 * - No source, or a failed download, shows the titled placeholder.
 */
export function GameCover({
  src,
  alt,
  className,
  onLoad,
  onError,
  style,
  editions,
  ...props
}: GameCoverProps) {
  const [failedSource, setFailedSource] = useState<Source>();
  const [containedSource, setContainedSource] = useState<Source>();
  const [failedPack, setFailedPack] = useState<string>();
  const title = (alt || "Jogo").replace(/^Capa de /, "");
  const hue = [...title].reduce(
    (sum, c) => (sum * 31 + c.charCodeAt(0)) % 360,
    0,
  );
  const hints = parseLocalCover(src);
  const listed = (editions || [])
    .filter((edition) => edition?.cover && edition?.title)
    .slice(0, MAX_EDITIONS)
    .map((edition) => edition.cover);
  const pack =
    listed.length >= MIN_EDITIONS
      ? listed
      : hints?.editions
        ? editionCoverUrls(hints)
        : [];
  const packKey = pack.join("|");
  if (pack.length >= MIN_EDITIONS && failedPack !== packKey)
    return (
      <GameCoverPack
        covers={pack}
        label={alt || `Capas das edições de ${title}`}
        className={className}
        style={style}
        loading={props.loading}
        decoding={props.decoding}
        fetchPriority={props.fetchPriority}
        onFail={() => setFailedPack(packKey)}
      />
    );
  if (!src || src === "/game-placeholder.svg" || failedSource === src)
    return (
      <div
        role="img"
        aria-label={alt || "Capa indisponível"}
        className={`relative flex flex-col items-center justify-center gap-3 overflow-hidden p-3 text-center ${className || ""}`}
        style={{
          background: `linear-gradient(155deg,hsl(${hue} 30% 23%),hsl(${hue} 15% 8%))`,
        }}
      >
        <span
          aria-hidden="true"
          className="absolute -right-4 -top-5 text-[90px] font-black text-white/5"
        >
          {title.charAt(0)}
        </span>
        <span className="relative text-sm font-bold leading-tight text-white/90">
          {title}
        </span>
        <span className="relative text-[8px] uppercase tracking-widest text-white/55">
          Capa indisponível
        </span>
      </div>
    );
  // A caller that already asks for `object-contain` frames the art itself (game page hero).
  const callerContains = /(?:^|\s)object-contain(?:\s|$)/.test(className || "");
  const contained =
    !callerContains && (hints?.contain || containedSource === src);
  const measure = (image: HTMLImageElement) => {
    if (
      !callerContains &&
      containedSource !== src &&
      shouldContain(image.naturalWidth, image.naturalHeight)
    )
      setContainedSource(src);
  };
  const image = (
    <img
      {...props}
      // An image the browser finished before hydration never fires onLoad.
      ref={(node) => {
        if (node?.complete && node.naturalWidth) measure(node);
      }}
      src={src}
      alt={alt}
      className={
        contained
          ? "relative z-[1] block h-auto w-full object-contain"
          : className
      }
      loading={props.loading || "lazy"}
      decoding={props.decoding || "async"}
      style={contained ? undefined : style}
      onLoad={(event) => {
        measure(event.currentTarget);
        onLoad?.(event);
      }}
      onError={(event) => {
        setFailedSource(src);
        onError?.(event);
      }}
    />
  );
  if (!contained) return image;
  const art = { backgroundImage: `url("${String(src).replace(/"/g, "%22")}")`, backgroundSize: "100% auto" } as const;
  // Flipped copies of the art (CSS backgrounds of the image already loaded: nothing new to fetch).
  // Below, the floor: a crisp reflection near the cover over a softer one that reaches further, so
  // focus falls off with distance. Above, a fainter one, like glass. Slightly cooler and dimmer than
  // the art, as reflections are.
  const copy = "pointer-events-none absolute inset-x-0 h-full -scale-y-100 saturate-[0.7] brightness-[0.85]";
  return (
    <div
      data-cover="contained"
      className={`relative isolate flex items-center justify-center overflow-hidden ${className || ""}`}
      style={{
        background:
          "radial-gradient(120% 60% at 50% 50%, color-mix(in srgb, var(--bg-3) 70%, rgb(255 255 255 / 0.06)), color-mix(in srgb, var(--bg-3) 55%, rgb(0 0 0)) 100%)",
        ...style,
      }}
    >
      {/* A breath of the art's own color in the slot, so very wide art doesn't float in a void. */}
      <img
          src={src}
          alt=""
          aria-hidden="true"
          loading={props.loading || "lazy"}
          decoding="async"
          className="pointer-events-none absolute inset-0 size-full scale-[1.35] object-cover opacity-20 blur-[16px]"
        />
      <span className="relative block w-full">
        <span
          aria-hidden="true"
          className={`${copy} bottom-full blur-[2.5px]`}
          style={{ ...art, ...reflection(0.32, 70, false), backgroundPosition: "50% 0%" }}
        />
        {image}
        <span
          aria-hidden="true"
          className={`${copy} top-[calc(100%+2px)] blur-[5px]`}
          style={{ ...art, ...reflection(0.42, 95, true), backgroundPosition: "50% 100%" }}
        />
        <span
          aria-hidden="true"
          className={`${copy} top-[calc(100%+2px)] blur-[0.6px]`}
          style={{ ...art, ...reflection(0.6, 40, true), backgroundPosition: "50% 100%" }}
        />
        {/* Where the box meets the glass: a tight contact shadow under its edge over a wider, softer
            occlusion spreading on the floor, so the reflection starts just below a dark seam. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[-4%] top-full z-[1] h-[22%] bg-[radial-gradient(50%_22%_at_50%_0%,rgb(0_0_0/0.6),transparent),radial-gradient(56%_100%_at_50%_0%,rgb(0_0_0/0.32),transparent)]"
        />
        {/* The box's own edges: a light top edge, faint side shades, a darker foot. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] shadow-[inset_0_1px_0_rgb(255_255_255/0.4),inset_1px_0_0_rgb(255_255_255/0.1),inset_-1px_0_0_rgb(0_0_0/0.28),inset_0_-1px_0_rgb(0_0_0/0.35)] bg-[linear-gradient(to_bottom,rgb(255_255_255/0.08),transparent_18%)]"
        />
      </span>
    </div>
  );
}