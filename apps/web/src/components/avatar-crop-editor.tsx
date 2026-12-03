"use client";

import { useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { AvatarCrop } from "@/lib/types";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";
import {
  avatarImageStyle,
  DEFAULT_AVATAR_CROP,
  normalizeAvatarCrop,
} from "./ui/avatar";

export const DEFAULT_AVATAR_SELECTION_CROP: AvatarCrop = {
  ...DEFAULT_AVATAR_CROP,
  zoom: 1.1,
};

export function AvatarCropEditor({
  imageUrl,
  name,
  crop: initialCrop,
  open,
  saving,
  onOpenChange,
  onSave,
}: {
  imageUrl: string | null;
  name: string;
  crop: AvatarCrop;
  open: boolean;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (crop: AvatarCrop) => void;
}) {
  const [crop, setCrop] = useState(initialCrop);
  const previewRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    crop: AvatarCrop;
  } | null>(null);

  function moveCrop(event: React.PointerEvent<HTMLDivElement>) {
    const start = dragRef.current;
    const preview = previewRef.current;
    if (!start || start.pointerId !== event.pointerId || !preview) return;
    const bounds = preview.getBoundingClientRect();
    setCrop(
      normalizeAvatarCrop({
        ...start.crop,
        x: start.crop.x - ((event.clientX - start.x) / bounds.width) * 100,
        y: start.crop.y - ((event.clientY - start.y) / bounds.height) * 100,
      }),
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Ajustar avatar"
      description="Arraste para enquadrar e use o zoom."
    >
      {imageUrl && (
        <div className="space-y-5 pt-1">
          <div
            ref={previewRef}
            onPointerDown={(event) => {
              dragRef.current = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                crop,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={moveCrop}
            onPointerUp={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                event.currentTarget.releasePointerCapture(event.pointerId);
              dragRef.current = null;
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
            className="relative mx-auto aspect-square w-full max-w-[16rem] cursor-grab touch-none overflow-hidden rounded-full bg-fill-3 shadow-[0_0_0_4px_var(--accent-soft)] active:cursor-grabbing"
          >
            <img
              draggable={false}
              src={imageUrl}
              alt={name}
              style={avatarImageStyle(crop)}
              className="size-full select-none object-cover"
            />
          </div>
          <p className="text-center text-subhead text-label-2">{name}</p>
          <label className="block">
            <span className="mb-1 flex items-center justify-between px-1 text-footnote font-medium text-label-2">
              Zoom
              <span className="tabular text-label">{crop.zoom.toFixed(2)}x</span>
            </span>
            <input
              aria-label="Zoom do avatar"
              type="range"
              min="1"
              max="2.5"
              step="0.05"
              value={crop.zoom}
              onChange={(event) =>
                setCrop((current) => ({
                  ...current,
                  zoom: Number(event.target.value),
                }))
              }
              className="h-11 w-full accent-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="gray" onClick={() => setCrop(DEFAULT_AVATAR_SELECTION_CROP)}>
              <RotateCcw aria-hidden />
              Centralizar
            </Button>
            <Button loading={saving} onClick={() => onSave(crop)}>
              Usar avatar
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
