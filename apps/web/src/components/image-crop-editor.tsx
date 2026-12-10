"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import {
  AVATAR_ZOOM_MAX,
  AVATAR_ZOOM_MIN,
  AVATAR_ZOOM_STEP,
  avatarCropAfterPan,
  avatarCropAfterZoom,
  cropFrameLabel,
  cropZoomLabel,
  imageCropLabels,
  zoomValueLabel,
  type AvatarImageSize,
} from "@clube-do-jogo/domain";
import { usePanZoom, type PanZoomPoint } from "@/hooks/use-pan-zoom";
import type { AvatarCrop } from "@/lib/types";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";
import { avatarImageStyle, normalizeAvatarCrop } from "./ui/avatar";
import { cn } from "@/lib/utils";

const KEY_STEP = 6;
const ZOOM_STEP = 1.1;

export function ImageCropEditor({
  imageUrl,
  name,
  crop: initialCrop,
  centered,
  open,
  saving,
  title,
  saveLabel,
  caption,
  frameClassName,
  overlay,
  onOpenChange,
  onSave,
}: {
  imageUrl: string | null;
  name: string;
  crop: AvatarCrop;
  centered: AvatarCrop;
  open: boolean;
  saving: boolean;
  title: string;
  saveLabel: string;
  caption?: ReactNode;
  frameClassName: string;
  overlay?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSave: (crop: AvatarCrop) => void;
}) {
  const [crop, setCrop] = useState(() => normalizeAvatarCrop(initialCrop));
  const [image, setImage] = useState<AvatarImageSize | null>(null);
  const [source, setSource] = useState({ imageUrl, open });
  if (source.imageUrl !== imageUrl || source.open !== open) {
    setSource({ imageUrl, open });
    if (imageUrl && (source.imageUrl !== imageUrl || open)) {
      setCrop(normalizeAvatarCrop(initialCrop));
      if (source.imageUrl !== imageUrl) setImage(null);
    }
  }

  const previewRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ crop, image });
  useEffect(() => {
    latest.current = { crop, image };
  });
  const start = useRef(crop);
  const frame = () => previewRef.current?.getBoundingClientRect();
  const local = (point: PanZoomPoint) => {
    const rect = frame();
    return rect ? { x: point.x - rect.left, y: point.y - rect.top } : point;
  };
  const size = () => {
    const rect = frame();
    return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
  };
  const zoomTo = (from: AvatarCrop, zoom: number, at?: PanZoomPoint) => {
    const { width, height } = size();
    return avatarCropAfterZoom(from, zoom, at ? local(at) : { x: width / 2, y: height / 2 }, { width, height }, latest.current.image);
  };

  const gesture = usePanZoom({
    onStart: () => {
      previewRef.current?.focus({ preventScroll: true });
      start.current = latest.current.crop;
      return true;
    },
    onRebase: () => {
      start.current = latest.current.crop;
    },
    onChange: ({ origin, pan, scale }) => {
      const from = start.current;
      const zoomed = scale !== 1 ? zoomTo(from, from.zoom * scale, origin) : from;
      setCrop(avatarCropAfterPan(zoomed, pan, size(), latest.current.image));
    },
    onWheelZoom: (factor, at) => setCrop((current) => zoomTo(current, current.zoom * factor, at)),
    onDoubleTap: () => setCrop(centered),
  });

  const previewNode = useCallback(
    (el: HTMLDivElement | null) => {
      previewRef.current = el;
      gesture(el);
    },
    [gesture],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? KEY_STEP * 4 : KEY_STEP;
    const arrows: Record<string, PanZoomPoint> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const arrow = arrows[event.key];
    if (arrow) setCrop((current) => avatarCropAfterPan(current, arrow, size(), image));
    else if (event.key === "+" || event.key === "=") setCrop((current) => zoomTo(current, current.zoom * ZOOM_STEP));
    else if (event.key === "-" || event.key === "_") setCrop((current) => zoomTo(current, current.zoom / ZOOM_STEP));
    else if (event.key === "0") setCrop(centered);
    else return;
    event.preventDefault();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={imageCropLabels.hint}
    >
      {imageUrl && (
        <div className="space-y-5 pt-1">
          <div
            ref={previewNode}
            tabIndex={0}
            role="group"
            aria-label={cropFrameLabel(name)}
            onKeyDown={onKeyDown}
            className={cn(
              "relative mx-auto w-full cursor-grab touch-none select-none overflow-hidden bg-fill-3 focus-visible:outline-offset-[-3px] active:cursor-grabbing",
              frameClassName,
            )}
          >
            <img
              draggable={false}
              src={imageUrl}
              alt={name}
              onLoad={(event) => {
                const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
                if (width > 0 && height > 0) setImage({ width, height });
              }}
              style={avatarImageStyle(crop)}
              className="pointer-events-none size-full select-none object-cover"
            />
            {overlay}
          </div>
          {caption && <p className="text-center text-subhead text-label-2">{caption}</p>}
          <label className="block">
            <span className="mb-1 flex items-center justify-between px-1 text-footnote font-medium text-label-2">
              {imageCropLabels.zoom}
              <span className="tabular text-label">{zoomValueLabel(crop.zoom)}</span>
            </span>
            <input
              aria-label={cropZoomLabel(name)}
              type="range"
              min={AVATAR_ZOOM_MIN}
              max={AVATAR_ZOOM_MAX}
              step={AVATAR_ZOOM_STEP}
              value={crop.zoom}
              onChange={(event) => setCrop((current) => zoomTo(current, Number(event.target.value)))}
              className="h-11 w-full accent-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="gray" onClick={() => setCrop(centered)}>
              <RotateCcw aria-hidden />
              {imageCropLabels.center}
            </Button>
            <Button loading={saving} onClick={() => onSave(crop)}>
              {saveLabel}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
