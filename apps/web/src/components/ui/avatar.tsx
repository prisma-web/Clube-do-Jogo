'use client';

import { useState } from 'react';
import { cn, initials } from '@/lib/utils';
import type { AvatarCrop } from '@/lib/types';
import { avatarImageStyle } from '@clube-do-jogo/domain';

export { DEFAULT_AVATAR_CROP, normalizeAvatarCrop, avatarImageStyle } from '@clube-do-jogo/domain';

export function Avatar({ src, name, crop, className, onImageError }: { src?: string | null; name?: string | null; crop?: AvatarCrop | null; className?: string; onImageError?: (src: string) => void }) {
  // An image that cannot be shown (deleted, blocked by the CSP, not an image) falls back to initials
  // instead of a broken-image icon. Keyed by URL, so a new avatar gets a fresh attempt.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && src !== failedSrc;
  return (
    <span className={cn('inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-zinc-800 text-xs font-bold text-zinc-300', className)}>
      {showImage ? (
        <img
          src={src!}
          alt={name || 'Avatar'}
          style={avatarImageStyle(crop)}
          className="size-full object-cover"
          onError={() => {
            setFailedSrc(src!);
            onImageError?.(src!);
          }}
        />
      ) : initials(name)}
    </span>
  );
}
