"use client";

import type { ComponentProps } from "react";
import type { AvatarCrop } from "@/lib/types";
import { ImageCropEditor } from "./image-crop-editor";
import { DEFAULT_AVATAR_CROP } from "./ui/avatar";

export const DEFAULT_AVATAR_SELECTION_CROP: AvatarCrop = {
  ...DEFAULT_AVATAR_CROP,
  zoom: 1.1,
};

type EditorProps = ComponentProps<typeof ImageCropEditor>;

export function AvatarCropEditor(props: Pick<EditorProps, "imageUrl" | "name" | "crop" | "open" | "saving" | "onOpenChange" | "onSave">) {
  return (
    <ImageCropEditor
      {...props}
      centered={DEFAULT_AVATAR_SELECTION_CROP}
      title="Ajustar avatar"
      saveLabel="Usar avatar"
      caption={props.name}
      frameClassName="aspect-square max-w-[16rem] rounded-full shadow-[0_0_0_4px_var(--accent-soft)]"
    />
  );
}
