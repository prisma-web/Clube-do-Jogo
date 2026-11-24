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
 * A game's cover in whatever frame the caller sizes with `className`.
 *
 * - Portrait art fills the frame as before.
 * - Landscape or square art is shown whole and sharp, never masked or blurred. Behind it sits an
 *   enlarged, blurred and dimmed copy; right at its top and bottom edges a short mirrored sliver
 *   of the art dissolves into that copy, so the cover seems to continue for a moment and fade.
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
          ? "block h-auto w-full object-contain"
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
  // A sliver of the art's own edge, mirrored across it, softened and faded out: the cover continues
  // for a few pixels and dissolves. CSS backgrounds of the image already loaded, so nothing new to fetch.
  const sliver = "pointer-events-none absolute inset-x-0 h-3 -scale-y-100 blur-[1.5px] sm:h-4";
  return (
    <div
      data-cover="contained"
      className={`relative isolate flex items-center justify-center overflow-hidden bg-bg-3 ${className || ""}`}
      style={style}
    >
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading={props.loading || "lazy"}
        decoding="async"
        className="pointer-events-none absolute inset-0 size-full scale-[1.35] object-cover blur-[12px] brightness-[0.62] saturate-[1.1]"
      />
      <span className="relative block w-full">
        <span
          aria-hidden="true"
          className={`${sliver} bottom-full [mask-image:linear-gradient(to_bottom,#000,transparent)]`}
          style={{ ...art, backgroundPosition: "50% 0%" }}
        />
        {image}
        <span
          aria-hidden="true"
          className={`${sliver} top-full [mask-image:linear-gradient(to_top,#000,transparent)]`}
          style={{ ...art, backgroundPosition: "50% 100%" }}
        />
      </span>
    </div>
  );
}
