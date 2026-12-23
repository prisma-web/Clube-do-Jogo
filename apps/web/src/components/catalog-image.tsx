"use client";

import { useCallback, useState, type ComponentProps } from "react";
import { CATALOG_VARIANTS_ON } from "@/lib/catalog-variants";
import { catalogImageSet, catalogPhoneSrcSet, DENSE_PHONE_MEDIA } from "@clube-do-jogo/domain";

type ImgProps = ComponentProps<"img">;

type Source = Pick<ImgProps, "src" | "srcSet" | "sizes">;

export function useCatalogImage(src: ImgProps["src"], sizes: string, loading?: ImgProps["loading"]) {
  const [failed, setFailed] = useState<ImgProps["src"]>();
  const set = CATALOG_VARIANTS_ON && failed !== src ? catalogImageSet(src) : null;
  const source: Source = set ? { ...set, sizes: loading === "lazy" ? `auto, ${sizes}` : sizes } : { src };
  const optimized = set !== null;
  const fallBack = useCallback(() => {
    if (optimized) setFailed(src);
    return optimized;
  }, [optimized, src]);
  return { source, fallBack };
}

export function CatalogImage({ src, alt, sizes, exactSizes, phoneShot, loading, onError, ...props }: Omit<ImgProps, "srcSet" | "sizes"> & { sizes: string; exactSizes?: boolean; phoneShot?: boolean }) {
  const { source, fallBack } = useCatalogImage(src, sizes, exactSizes ? undefined : loading);
  const phoneSet = phoneShot && source.srcSet ? catalogPhoneSrcSet(src) : null;
  const image = (
    <img
      {...props}
      alt={alt}
      loading={loading}
      {...source}
      onError={(event) => {
        if (!fallBack()) onError?.(event);
      }}
    />
  );
  if (!phoneSet) return image;
  return (
    <picture className="contents">
      <source media={DENSE_PHONE_MEDIA} srcSet={phoneSet} sizes={source.sizes} />
      {image}
    </picture>
  );
}
