'use client';

import { useState } from 'react';
import { CatalogImage } from '@/components/catalog-image';
import { markImageArrival, settleImageArrival } from '@/lib/image-arrival';
import { cn, initials } from '@/lib/utils';
import type { AvatarCrop } from '@/lib/types';
import { avatarImageStyle, avatarImageWidth } from '@clube-do-jogo/domain';

export { DEFAULT_AVATAR_CROP, normalizeAvatarCrop, avatarImageStyle } from '@clube-do-jogo/domain';

export function Avatar({ src, name, crop, className, width = 96, onImageError }: { src?: string | null; name?: string | null; crop?: AvatarCrop | null; className?: string; width?: number; onImageError?: (src: string) => void }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && src !== failedSrc;
  return (
    <span className={cn('inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--avatar-fill,color-mix(in_srgb,var(--label)_13%,var(--bg-2)))] text-xs font-semibold text-label-2 shadow-[inset_0_0_0_0.5px_var(--separator)]', className)}>
      {showImage ? (
        <CatalogImage
          ref={markImageArrival}
          onLoad={(event) => settleImageArrival(event.currentTarget)}
          src={src!}
          sizes={`${avatarImageWidth(src, width, crop)}px`}
          exactSizes
          loading="lazy"
          decoding="async"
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

export function AvatarStack({
  people,
  max = 4,
  size = 'size-7',
  ring = 'var(--bg-2)',
  fill,
  className,
  avatarClassName,
}: {
  people: ReadonlyArray<{ id: string; name?: string | null; avatar_url?: string | null; avatar_crop?: AvatarCrop | null }>;
  max?: number;
  size?: string;
  ring?: string;
  fill?: string;
  className?: string;
  avatarClassName?: string;
}) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const style = { '--avatar-ring': ring, ...(fill ? { '--avatar-fill': fill } : {}) } as React.CSSProperties;
  const circle = cn(size, 'ring-2 ring-[var(--avatar-ring)] text-[10px]', avatarClassName);
  return (
    <span style={style} className={cn('flex items-center -space-x-2', className)}>
      {shown.map((person) => (
        <Avatar key={person.id} src={person.avatar_url} crop={person.avatar_crop} name={person.name} className={circle} />
      ))}
      {rest > 0 && (
        <span
          className={cn(
            'tabular inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--avatar-fill,color-mix(in_srgb,var(--label)_13%,var(--bg-2)))] font-semibold text-label-2',
            circle,
          )}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}
