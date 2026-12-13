"use client";
import { useState, type CSSProperties, type ImgHTMLAttributes } from "react";
import {
  MAX_EDITIONS,
  MIN_EDITIONS,
  coverAspect,
  coverFit,
  catalogVariantUrl,
  editionCoverUrls,
  isCatalogOriginal,
  parseLocalCover,
} from "@clube-do-jogo/domain";
import { markImageArrival, settleImageArrival } from "@/lib/image-arrival";
import { GameCoverPack } from "./game-cover-pack";

export type GameCoverEdition = { title: string; cover: string };

type GameCoverProps = ImgHTMLAttributes<HTMLImageElement> & {
  editions?: readonly GameCoverEdition[] | null;
  hero?: boolean;
};
type Source = ImgHTMLAttributes<HTMLImageElement>["src"];
const VARIANTS_ON = process.env.NEXT_PUBLIC_CATALOG_VARIANTS === "1";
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
  ...props
}: GameCoverProps) {
  const [failedSource, setFailedSource] = useState<Source>();
  const [measured, setMeasured] = useState<{ src: Source; aspect: number }>();
  const [failedPack, setFailedPack] = useState<string>();
  const [variantFailed, setVariantFailed] = useState<Source>();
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
  const late = fit === "contain" && hinted === null;
  const measure = (image: HTMLImageElement) => {
    if (aspect === null && image.naturalWidth && image.naturalHeight)
      setMeasured({ src, aspect: image.naturalWidth / image.naturalHeight });
  };
  const frameStyle: AspectStyle | undefined =
    fit === "contain" && aspect ? { ...style, "--cover-aspect": aspect } : style;
  const variant =
    VARIANTS_ON && !hero && !props.srcSet && typeof src === "string" && isCatalogOriginal(src) && variantFailed !== src;
  const variantProps = variant
    ? {
        src: catalogVariantUrl(src, 400),
        srcSet: `${catalogVariantUrl(src, 200)} 200w, ${catalogVariantUrl(src, 400)} 400w, ${src} 600w`,
        sizes: props.sizes ?? (props.loading === "eager" ? "300px" : "auto, 200px"),
      }
    : null;
  return (
    <span
      data-cover={fit}
      className={`ui-cover ${late ? "ui-arrive" : ""} ${className || ""}`}
      style={frameStyle}
    >
      <img
        {...props}
        ref={(node) => {
          markImageArrival(node);
          if (node?.complete) measure(node);
        }}
        src={src}
        {...variantProps}
        alt={alt}
        className="ui-cover-art"
        loading={props.loading || "lazy"}
        decoding={props.decoding || "async"}
        onLoad={(event) => {
          settleImageArrival(event.currentTarget);
          measure(event.currentTarget);
          onLoad?.(event);
        }}
        onError={(event) => {
          if (variant) {
            setVariantFailed(src);
            return;
          }
          setFailedSource(src);
          onError?.(event);
        }}
      />
      {hero && fit === "contain" ? (
        <img src={src} alt="" aria-hidden="true" decoding="async" className="ui-cover-backdrop" />
      ) : null}
    </span>
  );
}
