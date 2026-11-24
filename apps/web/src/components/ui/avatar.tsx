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
    <span className={cn('inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-fill-2 text-xs font-semibold text-label-2 shadow-[inset_0_0_0_0.5px_var(--separator)]', className)}>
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

/**
 * Avatares sobrepostos (membros, participantes). Mostra até `max` e um "+N" no fim.
 * Cada avatar ganha um anel da cor do fundo para separar os círculos.
 */
export function AvatarStack({
  people,
  max = 4,
  size = 'size-7',
  className,
}: {
  people: ReadonlyArray<{ id: string; name?: string | null; avatar_url?: string | null; avatar_crop?: AvatarCrop | null }>;
  max?: number;
  /** Classe de tamanho do Tailwind (ex.: `size-7`). */
  size?: string;
  className?: string;
}) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span className={cn('flex items-center -space-x-2', className)}>
      {shown.map((person) => (
        <Avatar key={person.id} src={person.avatar_url} crop={person.avatar_crop} name={person.name} className={cn(size, 'ring-2 ring-[var(--bg-2)] text-[10px]')} />
      ))}
      {rest > 0 && (
        <span className={cn(size, 'inline-flex items-center justify-center rounded-full bg-fill-2 text-[10px] font-semibold text-label-2 ring-2 ring-[var(--bg-2)] tabular')}>+{rest}</span>
      )}
    </span>
  );
}
