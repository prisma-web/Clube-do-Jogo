'use client';

import { useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, UserRound } from 'lucide-react';
import { useUrlDialog } from '@/hooks/use-url-state';
import { useApp } from './app-provider';
import { ImageViewer } from './image-viewer';
import { AvatarCropEditor, DEFAULT_AVATAR_SELECTION_CROP } from './avatar-crop-editor';
import { normalizeAvatarCrop } from './ui/avatar';

/** The full-screen viewer every image list opens (game gallery, mugshots, note images). */
export { ImageViewer as ImageGalleryDialog };

export const AVATAR_UNAVAILABLE_MESSAGE = 'Não é possível usar esta imagem como avatar aqui.';

/**
 * The address to store as a profile avatar, or null when the image cannot be one. Profiles only
 * accept https or protocol-relative URLs (profiles_avatar_url_valid, at most 2048 characters);
 * local catalog media is served from a relative path, usable only on an https origin.
 */
export function avatarUrlFor(url: string): string | null {
  let absolute = url.trim();
  if (absolute.startsWith('/') && !absolute.startsWith('//')) {
    if (typeof window === 'undefined' || window.location.protocol !== 'https:') return null;
    absolute = new URL(absolute, window.location.origin).toString();
  }
  return /^(https:)?\/\/\S+$/.test(absolute) && absolute.length <= 2048 ? absolute : null;
}

export function GameGallery({ title, images }: { title: string; images: string[] }) {
  const gallery = useUrlDialog('gallery', { source: 'game-media' });
  const carouselRef = useRef<HTMLDivElement>(null);
  const { profile, updateProfile, notify } = useApp();
  const [avatarTarget, setAvatarTarget] = useState<string | null>(null);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);
  const requestedIndex = Number(gallery.getParam('image') || 0);
  const activeIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < images.length ? requestedIndex : 0;

  const show = (index: number) => {
    gallery.show({ image: index });
  };
  if (!images.length) return null;

  const moveCarousel = (direction: 'previous' | 'next') => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    carousel.scrollBy({ left: (direction === 'next' ? 1 : -1) * carousel.clientWidth * .82, behavior: 'smooth' });
  };

  const isCurrentAvatar = (url: string) => Boolean(profile?.avatar_url) && profile?.avatar_url === avatarUrlFor(url);
  const cropFor = (url: string) => isCurrentAvatar(url) ? normalizeAvatarCrop(profile!.avatar_crop) : DEFAULT_AVATAR_SELECTION_CROP;
  const chooseAvatarTarget = (url: string) => {
    if (avatarUrlFor(url)) setAvatarTarget(url);
    else notify(AVATAR_UNAVAILABLE_MESSAGE);
  };
  const saveAvatar = async (crop: ReturnType<typeof normalizeAvatarCrop>) => {
    if (!avatarTarget || updatingAvatar) return;
    const avatarUrl = avatarUrlFor(avatarTarget);
    if (!avatarUrl) {
      setAvatarTarget(null);
      notify(AVATAR_UNAVAILABLE_MESSAGE);
      return;
    }
    setUpdatingAvatar(true);
    const saved = await updateProfile({ avatar_url: avatarUrl, avatar_crop: normalizeAvatarCrop(crop) });
    setUpdatingAvatar(false);
    if (saved) {
      setAvatarTarget(null);
      notify('Imagem da galeria definida como avatar.');
    }
  };

  return (
    <>
      <div className="relative">
        <div ref={carouselRef} className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-2 [scroll-padding-inline:1rem] sm:px-8 sm:[scroll-padding-inline:2rem] min-[900px]:px-10 min-[900px]:[scroll-padding-inline:2.5rem] min-[1400px]:px-14">
          {images.map((url, index) => {
            const selected = isCurrentAvatar(url);
            return <div key={`${url}-${index}`} className={`group relative max-w-3xl shrink-0 snap-start overflow-hidden rounded-card bg-fill-3 ${images.length === 1 ? 'aspect-video w-[calc(100%-2rem)] sm:w-[calc(100%-4rem)]' : 'aspect-[16/10] w-[84%] sm:w-[56%]'}`}>
              <button type="button" onClick={() => show(index)} aria-label={`Abrir imagem ${index + 1} da galeria`} className="absolute inset-0 cursor-zoom-in">
              <img src={url} alt={`Cena ${index + 1} de ${title}`} loading="lazy" decoding="async" className="size-full object-cover" />
              </button>
              <button type="button" disabled={updatingAvatar} onClick={() => chooseAvatarTarget(url)} aria-label={selected ? 'Ajustar enquadramento do avatar atual' : 'Usar imagem como avatar'} title={selected ? 'Ajustar enquadramento' : 'Usar como avatar'} className={`hit absolute right-2.5 top-2.5 grid size-9 place-items-center rounded-full transition-transform press:scale-90 disabled:opacity-40 ${selected ? 'bg-accent text-accent-fg' : 'glass text-label'}`}>
                {selected ? <Check className="size-4" /> : <UserRound className="size-4" />}
              </button>
            </div>;
          })}
        </div>
        {images.length > 1 && <>
          <button type="button" onClick={() => moveCarousel('previous')} aria-label="Imagem anterior" title="Imagem anterior" className="glass hover-only-grid absolute left-6 top-1/2 size-10 -translate-y-1/2 place-items-center rounded-full text-label sm:left-10"><ChevronLeft className="size-5" /></button>
          <button type="button" onClick={() => moveCarousel('next')} aria-label="Próxima imagem" title="Próxima imagem" className="glass hover-only-grid absolute right-6 top-1/2 size-10 -translate-y-1/2 place-items-center rounded-full text-label sm:right-10"><ChevronRight className="size-5" /></button>
        </>}
      </div>

      <ImageViewer title={title} images={images} open={gallery.open} onOpenChange={open => { if (!open) gallery.close(); }} activeIndex={activeIndex} onActiveIndexChange={index => gallery.setParam('image', index)} />
      <AvatarCropEditor key={avatarTarget || 'empty'} imageUrl={avatarTarget} name={`Imagem de ${title}`} crop={avatarTarget ? cropFor(avatarTarget) : DEFAULT_AVATAR_SELECTION_CROP} open={Boolean(avatarTarget)} saving={updatingAvatar} onOpenChange={open => { if (!open && !updatingAvatar) setAvatarTarget(null); }} onSave={crop => { void saveAvatar(crop); }} />
    </>
  );
}
