"use client";
import { useState, type CSSProperties, type ImgHTMLAttributes } from "react";
import {
  DENSE_PHONE_MEDIA,
  MAX_EDITIONS,
  MIN_EDITIONS,
  catalogImageFor,
  coverAspect,
  coverFit,
  editionCoverUrls,
  parseLocalCover,
} from "@clube-do-jogo/domain";
import { markImageArrival, settleImageArrival } from "@/lib/image-arrival";
import { useCatalogImage } from "./catalog-image";
import { GameCoverPack } from "./game-cover-pack";

export type GameCoverEdition = { title: string; cover: string };

type GameCoverProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "srcSet"> & {
  editions?: readonly GameCoverEdition[] | null;
  hero?: boolean;
  phoneGrid?: boolean;
  exactSizes?: boolean;
};
type Source = ImgHTMLAttributes<HTMLImageElement>["src"];
export const HERO_COVER_SIZES = "(min-width: 1800px) 338px, (min-width: 1200px) 293px, (min-width: 900px) 225px, (min-width: 640px) 144px, 117px";
type AspectStyle = CSSProperties & { "--cover-aspect"?: number };

export function GameCover({
  src,
  alt,
  className,
  onLoad,
  onError,
  style,
  editions,
  hero,
  phoneGrid,
  exactSizes,
  sizes = hero ? HERO_COVER_SIZES : "200px",
  loading = "lazy",
  ...props
}: GameCoverProps) {
  const [failedSource, setFailedSource] = useState<Source>();
  const [measured, setMeasured] = useState<{ src: Source; aspect: number; late: boolean }>();
  const [failedPack, setFailedPack] = useState<string>();
  const { source, fallBack } = useCatalogImage(src, sizes, exactSizes ? undefined : loading);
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
        loading={loading}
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
        <span className="relative text-sm font-semibold leading-tight text-white/90">
          {title}
        </span>
        <span className="relative text-[10px] text-white/70">
          Capa indisponível
        </span>
      </div>
    );
  const bare = /(?:^|\s)object-contain(?:\s|$)/.test(className || "");
  const hinted = coverAspect(src);
  const aspect = hinted ?? (measured?.src === src ? measured.aspect : null);
  const fit = bare ? "bare" : (coverFit(aspect) ?? "pending");
  const late = fit === "contain" && hinted === null && measured?.late;
  const measure = (image: HTMLImageElement, late: boolean) => {
    if (aspect === null && image.naturalWidth && image.naturalHeight)
      setMeasured({ src, aspect: image.naturalWidth / image.naturalHeight, late });
  };
  const frameStyle: AspectStyle | undefined =
    fit === "contain" && aspect ? { ...style, "--cover-aspect": aspect } : style;
  const art = (
    <img
      {...props}
      ref={(node) => {
        markImageArrival(node);
        if (node?.complete) measure(node, false);
      }}
      loading={loading}
      {...source}
      alt={alt}
      className="ui-cover-art"
      decoding={props.decoding || "async"}
      onLoad={(event) => {
        settleImageArrival(event.currentTarget);
        measure(event.currentTarget, true);
        onLoad?.(event);
      }}
      onError={(event) => {
        if (fallBack()) return;
        setFailedSource(src);
        onError?.(event);
      }}
    />
  );
  return (
    <span
      suppressHydrationWarning
      data-cover={fit}
      className={`ui-cover ${late ? "ui-arrive" : ""} ${className || ""}`}
      style={frameStyle}
    >
      {phoneGrid && source.srcSet && typeof src === "string" ? (
        <picture className="contents">
          <source media={DENSE_PHONE_MEDIA} srcSet={catalogImageFor(src, 200, 2)} />
          {art}
        </picture>
      ) : (
        art
      )}
      {hero && fit === "contain" ? (
        <img {...source} alt="" aria-hidden="true" decoding="async" className="ui-cover-backdrop" />
      ) : null}
    </span>
  );
}
