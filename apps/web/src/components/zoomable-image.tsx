"use client";

import { useUrlDialog } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import { ImageViewer } from "./image-viewer";

export function ZoomableImage({
  source,
  src,
  largeSrc = src,
  label,
  title,
  className,
  children,
}: {
  source: string;
  src: string | null | undefined;
  largeSrc?: string | null;
  label: string;
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  const viewer = useUrlDialog("gallery", { source });
  if (!src) return <div className={className}>{children}</div>;
  const large = largeSrc || src;
  return (
    <>
      <button
        type="button"
        onPointerDown={() => {
          if (large !== src) new Image().src = large;
        }}
        onClick={() => viewer.show()}
        aria-label={label}
        className={cn("block cursor-zoom-in text-left transition-transform duration-150 press:scale-[0.97]", className)}
      >
        {children}
      </button>
      <ImageViewer
        title={title}
        images={[large]}
        thumbnails={[src]}
        open={viewer.open}
        onOpenChange={(open) => {
          if (!open) viewer.close();
        }}
        activeIndex={0}
        onActiveIndexChange={() => {}}
      />
    </>
  );
}
