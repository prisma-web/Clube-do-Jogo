"use client";

import type { ComponentProps } from "react";
import { DEFAULT_AVATAR_SELECTION_CROP, imageAvatarLabels } from "@clube-do-jogo/domain";
import { ImageCropEditor } from "./image-crop-editor";

type EditorProps = ComponentProps<typeof ImageCropEditor>;

export function AvatarCropEditor(props: Pick<EditorProps, "imageUrl" | "name" | "crop" | "open" | "saving" | "onOpenChange" | "onSave">) {
  return (
    <ImageCropEditor
      {...props}
      centered={DEFAULT_AVATAR_SELECTION_CROP}
      title={imageAvatarLabels.editorTitle}
      saveLabel={imageAvatarLabels.save}
      caption={props.name}
      frameClassName="aspect-square max-w-[16rem] rounded-full shadow-[0_0_0_4px_var(--accent-soft)]"
    />
  );
}
