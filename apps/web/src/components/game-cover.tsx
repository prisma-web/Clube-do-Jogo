"use client";
import { useState, type ImgHTMLAttributes } from "react";
export function GameCover({
  src,
  alt,
  className,
  onLoad,
  onError,
  style,
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  const [failedSource, setFailedSource] =
    useState<ImgHTMLAttributes<HTMLImageElement>["src"]>();
  const [landscapeSource, setLandscapeSource] =
    useState<ImgHTMLAttributes<HTMLImageElement>["src"]>();
  const title = (alt || "Jogo").replace(/^Capa de /, "");
  const hue = [...title].reduce(
    (sum, c) => (sum * 31 + c.charCodeAt(0)) % 360,
    0,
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
  return (
    <img
      {...props}
      src={src}
      alt={alt}
      className={className}
      loading={props.loading || "lazy"}
      decoding={props.decoding || "async"}
      style={{
        ...style,
        ...(landscapeSource === src
          ? {
              objectFit: "contain",
              background: `hsl(${hue} 14% 10%)`,
            }
          : {}),
      }}
      onLoad={(event) => {
        const image = event.currentTarget;
        if (image.naturalWidth > image.naturalHeight * 1.1)
          setLandscapeSource(src);
        onLoad?.(event);
      }}
      onError={(event) => {
        setFailedSource(src);
        onError?.(event);
      }}
    />
  );
}
